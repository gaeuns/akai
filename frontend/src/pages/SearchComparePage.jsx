import { useState } from 'react';
import { Link } from 'react-router-dom';
import { compareSearch } from '../api/admin.js';
import EvidenceModal from '../components/EvidenceModal.jsx';

// F-10 (관리자): 같은 질문을 키워드 검색과 임베딩 검색으로 찾아 점수와 함께 나란히 보여 준다.
// 답변은 만들지 않고 검색만 한다. 질문하기에서 쓰는 방식은 서버 설정(app.search.strategy)을 따른다.
const PREVIEW_LENGTH = 160;

const EXAMPLES = ["'A' 학점은 몇퍼센트가 받을 수 있나?", '휴학은 최대 몇 학기까지 가능한가요?'];

export default function SearchComparePage() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // 원문 보기 팝업에 띄울 조각 (질문하기의 근거 원문 팝업을 그대로 쓴다)
  const [opened, setOpened] = useState(null);

  const search = async (text) => {
    if (!text.trim()) {
      setError('질문을 입력하세요.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setResult(await compareSearch(text.trim()));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    search(question);
  };

  const runExample = (example) => {
    setQuestion(example);
    search(example);
  };

  return (
    <section>
      <h1>검색 방식 비교</h1>
      <p className="muted">
        같은 질문을 키워드 검색과 임베딩 검색으로 찾아 비교합니다. 기준을 넘은 조각만 답변의 근거로
        쓰이고, 하나도 없으면 &quot;문서에서 찾을 수 없음&quot;으로 답합니다.
      </p>

      <form className="search" onSubmit={handleSubmit}>
        <label htmlFor="search-compare-question" className="visually-hidden">
          비교할 질문
        </label>
        <input
          id="search-compare-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="비교할 질문"
        />
        <button type="submit" disabled={loading}>
          {loading ? '검색 중...' : '비교'}
        </button>
      </form>
      <p className="muted small">
        예시:{' '}
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="ghost small-button"
            onClick={() => runExample(example)}
          >
            {example}
          </button>
        ))}
      </p>

      <p className="visually-hidden" role="status">
        {loading ? '두 검색 방식으로 찾는 중입니다.' : ''}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="strategy-grid">
          <StrategyColumn
            title="키워드 검색"
            result={result.keyword}
            onOpen={(item) => setOpened({ ...item, question: result.question })}
          />
          <StrategyColumn
            title="임베딩 검색"
            result={result.embedding}
            onOpen={(item) => setOpened({ ...item, question: result.question })}
          />
        </div>
      )}
      {opened && <EvidenceModal evidence={opened} onClose={() => setOpened(null)} />}
    </section>
  );
}

// 키워드 검색 점수는 맞은 키워드 비율이라 "3개 중 2개"로, 임베딩 점수는 유사도라 소수로 보여 준다
function formatScore(score, keywords) {
  if (keywords && keywords.length > 0) {
    return `키워드 ${keywords.length}개 중 ${Math.round(score * keywords.length)}개`;
  }
  return `유사도 ${score.toFixed(3)}`;
}

function StrategyColumn({ title, result, onOpen }) {
  const relevantCount = result.results.filter((item) => item.relevant).length;

  return (
    <div className="strategy-column">
      <h2>{title}</h2>
      <p className="muted small">
        기준: {result.criterion} · {result.elapsedMillis}ms · 근거로 쓰이는 조각 {relevantCount}개
      </p>
      {result.keywords && (
        <p className="small">
          뽑은 키워드:{' '}
          {result.keywords.length > 0 ? (
            result.keywords.map((keyword) => (
              <span key={keyword} className="keyword-chip">
                {keyword}
              </span>
            ))
          ) : (
            <span className="muted">없음</span>
          )}
        </p>
      )}
      {result.error && (
        <p className="error" role="alert">
          {result.error}
        </p>
      )}
      {!result.error && result.results.length === 0 && (
        <p className="answer-not-found">찾은 조각 없음 → 문서에서 찾을 수 없음</p>
      )}
      {!result.error && result.results.length > 0 && relevantCount === 0 && (
        <p className="answer-not-found">기준을 넘은 조각 없음 → 문서에서 찾을 수 없음</p>
      )}
      <ol className="scored-list">
        {result.results.map((item) => (
          <li key={item.chunkId} className={item.relevant ? 'scored relevant' : 'scored'}>
            <div className="scored-head">
              <Link to={`/documents/${item.documentId}`}>
                {item.documentTitle} · {item.pageNo}쪽
              </Link>
              <span className="score">{formatScore(item.score, result.keywords)}</span>
            </div>
            <div className="score-bar">
              <span style={{ width: `${Math.max(0, Math.min(1, item.score)) * 100}%` }} />
            </div>
            <p className="small">
              {item.content.length > PREVIEW_LENGTH
                ? `${item.content.slice(0, PREVIEW_LENGTH)}…`
                : item.content}
            </p>
            <div className="scored-foot">
              <span className="muted small">{item.relevant ? '근거로 사용' : '기준 미달'}</span>
              <button type="button" className="ghost small-button" onClick={() => onOpen(item)}>
                원문 보기
              </button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
