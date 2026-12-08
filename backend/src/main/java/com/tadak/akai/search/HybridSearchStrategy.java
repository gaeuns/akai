package com.tadak.akai.search;

import com.tadak.akai.ai.AiServiceException;
import com.tadak.akai.domain.Chunk;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * F-06 · Strategy: 키워드 검색을 먼저 하고, 근거를 못 찾았을 때만 임베딩 검색으로 다시 찾는다.
 * 키워드가 찾은 질문은 결과가 키워드 검색과 같고, 표현이 달라 키워드가 놓친 질문만 임베딩이 맡는다.
 *
 * <p>임베딩 결과는 두 단계로 거른다. 먼저 가장 비슷한 조각의 유사도가 min-similarity(0.42)보다 낮으면
 * 문서와 관련 없는 질문으로 보고 빈 목록을 돌려준다(QaService는 AI를 부르지 않는다). 단독 임베딩 기준 0.35는
 * 답 없는 질문 7개 중 5개를 통과시켰기 때문이다(D-10). 관련 있는 질문이면 상위 조각 중 단독 임베딩 기준(0.35)을
 * 넘는 조각을 함께 보낸다. 정답이 1위가 아닌 조각에 있는 경우가 있어서다(예: 계정 잠금 질문의 정답은 2위).
 */
@Component
public class HybridSearchStrategy implements SearchStrategy {

    static final int MAX_RESULTS = 3;

    private static final Logger log = LoggerFactory.getLogger(HybridSearchStrategy.class);

    private final KeywordSearchStrategy keywordSearchStrategy;
    private final EmbeddingSearchStrategy embeddingSearchStrategy;
    private final double minSimilarity;

    public HybridSearchStrategy(
            KeywordSearchStrategy keywordSearchStrategy,
            EmbeddingSearchStrategy embeddingSearchStrategy,
            @Value("${app.search.hybrid.min-similarity:0.42}") double minSimilarity) {
        this.keywordSearchStrategy = keywordSearchStrategy;
        this.embeddingSearchStrategy = embeddingSearchStrategy;
        this.minSimilarity = minSimilarity;
    }

    @Override
    public List<Chunk> search(String question) {
        List<Chunk> byKeyword = keywordSearchStrategy.search(question);
        if (!byKeyword.isEmpty()) {
            return byKeyword;
        }
        try {
            List<ScoredChunk> ranked = embeddingSearchStrategy.rank(question, MAX_RESULTS);
            if (ranked.isEmpty() || ranked.get(0).score() < minSimilarity) {
                return List.of();
            }
            return ranked.stream()
                    .filter(ScoredChunk::relevant)
                    .map(ScoredChunk::chunk)
                    .toList();
        } catch (AiServiceException e) {
            log.warn("임베딩 검색 실패, 키워드 결과(없음)로 답함: {}", e.getMessage());
            return List.of();
        }
    }

    public double getMinSimilarity() {
        return minSimilarity;
    }
}
