import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchStatistics } from '../api/admin.js';
import { formatDateTime } from '../utils/format.js';

// F-09 (관리자): 저장된 질문·답변으로 계산한 품질 지표. NF-01(찾을 수 없음 응답), NF-02(5초 이내 응답)
function formatPercent(value) {
  return value == null ? '—' : `${value.toFixed(1)}%`;
}

const STRATEGY_NAMES = {
  keyword: '키워드 검색',
  embedding: '임베딩 검색',
  hybrid: '키워드 + 임베딩 보완',
};

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStats(await fetchStatistics());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 브라우저 탭·방문 기록에서 화면을 구분할 수 있게 한다
  useEffect(() => {
    const previousTitle = document.title;
    document.title = '품질 지표 · AKAI';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  if (loading && !stats) {
    return <p>불러오는 중...</p>;
  }
  if (error) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }

  const maxUsage = Math.max(1, ...stats.topDocuments.map((doc) => doc.evidenceCount));

  return (
    <section>
      <div className="dashboard-head">
        <h1>품질 지표</h1>
        <button type="button" className="ghost" onClick={load} disabled={loading}>
          새로고침
        </button>
      </div>
      <p className="muted small">
        검색 방식: <strong>{STRATEGY_NAMES[stats.searchStrategy] ?? stats.searchStrategy}</strong> ·
        조각 {stats.chunkCount}개 중 임베딩 계산 {stats.embeddedChunkCount}개
      </p>

      <div className="stat-cards">
        <StatCard label="문서" value={stats.documentCount} />
        <StatCard label="질문" value={stats.questionCount} />
        <StatCard
          label="찾을 수 없음 응답 비율"
          value={formatPercent(stats.notFoundRate)}
          note={`전체 질문 중 · ${stats.notFoundCount}건 · 근거 조각이 없거나 근거로 답할 수 없으면 답을 만들지 않음`}
        />
        <StatCard
          label="평균 응답 시간"
          value={
            stats.averageResponseSeconds == null
              ? '—'
              : `${stats.averageResponseSeconds.toFixed(1)}초`
          }
          note="검색~답변 (목표 5초 이내)"
        />
        <StatCard
          label="5초 이내 응답"
          value={formatPercent(stats.within5sRate)}
          note="목표: 5초 이내"
        />
      </div>
      <p className="muted small stat-footnote">AI 무응답으로 실패한 질문은 집계되지 않습니다.</p>

      <h2>근거로 많이 쓰인 문서</h2>
      {stats.topDocuments.length === 0 ? (
        <p className="muted">아직 근거로 쓰인 문서가 없습니다.</p>
      ) : (
        <ul className="usage-list">
          {stats.topDocuments.map((doc) => (
            <li key={doc.documentId}>
              <Link to={`/documents/${doc.documentId}`}>{doc.title}</Link>
              <div className="score-bar">
                <span style={{ width: `${(doc.evidenceCount / maxUsage) * 100}%` }} />
              </div>
              <span className="muted small">근거 {doc.evidenceCount}회</span>
            </li>
          ))}
        </ul>
      )}

      <h2>답하지 않은 최근 질문</h2>
      <p className="muted small">
        범위 밖 질문은 정상 거절입니다. 범위 안 질문이 반복되면 문서 추가·검색 개선을 검토하세요.
      </p>
      {stats.recentNotFound.length === 0 ? (
        <p className="muted">없습니다.</p>
      ) : (
        <ul className="not-found-list">
          {stats.recentNotFound.map((item, index) => (
            <li key={index}>
              {item.question} <span className="muted small">· {formatDateTime(item.askedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatCard({ label, value, note }) {
  return (
    <div className="stat-card">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}
