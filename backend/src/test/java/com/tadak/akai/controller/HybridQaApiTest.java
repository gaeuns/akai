package com.tadak.akai.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tadak.akai.ai.AiServiceException;
import com.tadak.akai.ai.OpenAiAdapter;
import com.tadak.akai.config.LoginUser;
import com.tadak.akai.domain.Chunk;
import com.tadak.akai.dto.QuestionRequest;
import com.tadak.akai.repository.DocumentRepository;
import com.tadak.akai.repository.QuestionRepository;
import com.tadak.akai.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * F-06 질문하기를 하이브리드 검색으로 했을 때(app.search.strategy=hybrid, PR #27).
 * 가짜 임베딩: 도서관 조각 (1,0,0), 보안 조각 (0,1,0). 질문 벡터의 첫째·둘째 값이 곧 각 조각과의 유사도다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:hybrid-qa-test;DB_CLOSE_DELAY=-1",
    "spring.jpa.hibernate.ddl-auto=create-drop",
    "app.upload-dir=build/test-uploads-hybrid-qa",
    "app.search.strategy=hybrid",
    "app.search.embedding.min-similarity=0.35",
    "app.search.hybrid.min-similarity=0.42"
})
class HybridQaApiTest {

    private static final String LIBRARY_RULE = "중앙도서관 대출 규정. 학부생은 도서를 5권까지 14일 동안 대출할 수 있다.";
    private static final String SECURITY_RULE = "정보보안 매뉴얼. 비밀번호는 90일마다 변경한다.";

    /** 키워드가 겹치지 않는 질문과 그 질문의 가짜 임베딩(도서관 유사도, 보안 유사도, 나머지) */
    private static final String BOTH_RELATED = "책을 빌리거나 로그인 암호를 바꾸는 방법은?";
    private static final String BELOW_GATE = "기숙사 입사 신청은 언제 하나요?";
    private static final Map<String, float[]> QUESTION_VECTORS = Map.of(
            BOTH_RELATED, unit(0.6f, 0.4f),
            BELOW_GATE, unit(0.41f, 0.38f));

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocumentRepository documentRepository;

    @Autowired
    private QuestionRepository questionRepository;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private OpenAiAdapter openAiAdapter;

    @BeforeEach
    void setUp() throws Exception {
        questionRepository.deleteAll();
        documentRepository.deleteAll();
        when(openAiAdapter.summarize(anyString())).thenReturn("요약");
        when(openAiAdapter.extractKeywords(anyString())).thenReturn(List.of("키워드"));
        when(openAiAdapter.embedAll(anyList())).thenAnswer(invocation -> {
            List<String> texts = invocation.getArgument(0);
            return texts.stream().map(HybridQaApiTest::fakeEmbedding).toList();
        });
        upload("library.txt", LIBRARY_RULE);
        upload("security.txt", SECURITY_RULE);
    }

    @Test
    void 키워드로_찾으면_질문을_임베딩하지_않고_키워드_근거로_답한다() throws Exception {
        String question = "비밀번호 변경 주기는?";
        when(openAiAdapter.generateAnswer(anyString(), anyList())).thenReturn("90일마다 바꿉니다.");

        ask(question)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.found").value(true))
                .andExpect(jsonPath("$.evidences", hasSize(1)))
                .andExpect(jsonPath("$.evidences[0].documentTitle").value("security"));

        verify(openAiAdapter, never()).embedAll(List.of(question));
    }

    @Test
    void 키워드가_없고_임베딩_1위가_기준_이상이면_단독_기준_이상_조각을_모두_AI에_보낸다() throws Exception {
        when(openAiAdapter.generateAnswer(anyString(), anyList())).thenReturn("두 문서를 참고하세요.");

        ask(BOTH_RELATED)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.found").value(true))
                .andExpect(jsonPath("$.evidences", hasSize(2)));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Chunk>> sent = ArgumentCaptor.forClass(List.class);
        verify(openAiAdapter).generateAnswer(any(), sent.capture());
        assertThat(sent.getValue()).extracting(Chunk::getContent).containsExactly(LIBRARY_RULE, SECURITY_RULE);
    }

    @Test
    void 키워드가_없고_임베딩_1위가_기준보다_낮으면_AI를_부르지_않는다() throws Exception {
        // 두 조각 모두 단독 임베딩 기준 0.35는 넘지만(0.41·0.38) 1위가 0.42 미만
        ask(BELOW_GATE)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.answer").value("문서에서 찾을 수 없음"))
                .andExpect(jsonPath("$.found").value(false))
                .andExpect(jsonPath("$.evidences", hasSize(0)));

        verify(openAiAdapter, never()).generateAnswer(anyString(), anyList());
    }

    @Test
    void 키워드가_없고_임베딩_API가_실패하면_AI를_부르지_않고_찾을_수_없음으로_답한다() throws Exception {
        when(openAiAdapter.embedAll(anyList())).thenThrow(new AiServiceException("시간 초과"));

        ask(BOTH_RELATED)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.answer").value("문서에서 찾을 수 없음"))
                .andExpect(jsonPath("$.found").value(false));

        verify(openAiAdapter, never()).generateAnswer(anyString(), anyList());
    }

    private static float[] fakeEmbedding(String text) {
        if (QUESTION_VECTORS.containsKey(text)) {
            return QUESTION_VECTORS.get(text);
        }
        return new float[] {text.contains("대출") ? 1f : 0f, text.contains("비밀번호") ? 1f : 0f, 0f};
    }

    /** 첫째·둘째 값을 그대로 두고 셋째 값으로 길이를 1로 맞춘다 */
    private static float[] unit(float library, float security) {
        return new float[] {library, security, (float) Math.sqrt(1 - library * library - security * security)};
    }

    private ResultActions ask(String question) throws Exception {
        return mockMvc.perform(post("/api/questions")
                .with(user(login("member01")))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new QuestionRequest(question))));
    }

    private void upload(String fileName, String content) throws Exception {
        MockMultipartFile file =
                new MockMultipartFile("file", fileName, "text/plain", content.getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/documents").file(file).with(user(login("admin01"))))
                .andExpect(status().isCreated());
    }

    private LoginUser login(String loginId) {
        return LoginUser.from(userRepository.findByLoginId(loginId).orElseThrow());
    }
}
