package com.tadak.akai.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.tadak.akai.ai.AiServiceException;
import com.tadak.akai.domain.Chunk;
import com.tadak.akai.domain.Document;
import com.tadak.akai.domain.FileType;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * F-06 하이브리드 검색(PR #27): 키워드가 찾으면 그대로, 못 찾으면 임베딩 1위가 0.42 이상일 때만
 * 상위 조각 중 단독 기준(0.35) 이상을 돌려준다. 임베딩이 실패하면 빈 목록이다.
 */
class HybridSearchStrategyTest {

    private static final double MIN_SIMILARITY = 0.42;
    private static final String QUESTION = "로그인 암호를 계속 틀리면 어떻게 되나요?";

    private final KeywordSearchStrategy keywordSearch = mock(KeywordSearchStrategy.class);
    private final EmbeddingSearchStrategy embeddingSearch = mock(EmbeddingSearchStrategy.class);
    private final HybridSearchStrategy strategy =
            new HybridSearchStrategy(keywordSearch, embeddingSearch, MIN_SIMILARITY);
    private final Document document = new Document("정보보안 매뉴얼", "security.txt", FileType.TXT, null);
    private final Chunk first = new Chunk(document, 1, 1, "비밀번호는 90일마다 변경한다.");
    private final Chunk second = new Chunk(document, 1, 2, "비밀번호를 5회 연속 틀리면 계정이 잠긴다.");
    private final Chunk third = new Chunk(document, 2, 3, "출장 계획서는 출발 14일 전까지 낸다.");

    @Test
    void 키워드가_찾으면_임베딩을_부르지_않고_키워드_결과를_돌려준다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of(second));

        assertThat(strategy.search(QUESTION)).containsExactly(second);
        verify(embeddingSearch, never()).rank(anyString(), anyInt());
    }

    @Test
    void 키워드가_없고_임베딩_1위가_기준보다_낮으면_빈_목록이다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenReturn(List.of(
                new ScoredChunk(first, 0.419, true),
                new ScoredChunk(second, 0.40, true)));

        // 단독 임베딩 기준(0.35)은 넘지만 1위가 0.42 미만이라 문서와 관련 없는 질문으로 본다
        assertThat(strategy.search(QUESTION)).isEmpty();
    }

    @Test
    void 임베딩_1위가_기준과_같으면_관련_있는_질문으로_본다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenReturn(List.of(new ScoredChunk(second, 0.42, true)));

        assertThat(strategy.search(QUESTION)).containsExactly(second);
    }

    @Test
    void 임베딩_1위가_기준_이상이면_상위_조각_중_단독_기준_이상만_순서대로_돌려준다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenReturn(List.of(
                new ScoredChunk(first, 0.45, true),
                new ScoredChunk(second, 0.36, true),
                new ScoredChunk(third, 0.30, false)));

        // 정답이 2위에 있는 경우(계정 잠금 질문)를 위해 1위만이 아니라 0.35 이상 조각을 함께 보낸다
        assertThat(strategy.search(QUESTION)).containsExactly(first, second);
    }

    @Test
    void 임베딩은_상위_3개까지만_요청한다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenReturn(List.of());

        strategy.search(QUESTION);

        verify(embeddingSearch).rank(QUESTION, HybridSearchStrategy.MAX_RESULTS);
        assertThat(HybridSearchStrategy.MAX_RESULTS).isEqualTo(3);
    }

    @Test
    void 조각이_하나도_없으면_빈_목록이다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenReturn(List.of());

        assertThat(strategy.search(QUESTION)).isEmpty();
    }

    @Test
    void 임베딩이_실패하면_빈_목록이고_키워드_검색을_다시_하지_않는다() {
        when(keywordSearch.search(QUESTION)).thenReturn(List.of());
        when(embeddingSearch.rank(QUESTION, 3)).thenThrow(new AiServiceException("시간 초과"));

        assertThat(strategy.search(QUESTION)).isEmpty();
        verify(keywordSearch, times(1)).search(QUESTION);
    }
}
