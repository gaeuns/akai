import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import AiBadge from '../components/AiBadge.jsx';
import ClassificationForm from '../components/ClassificationForm.jsx';
import TagChips from '../components/TagChips.jsx';
import { deleteDocument, fetchDocument, updateSummary } from '../api/documents.js';
import { useAuth } from '../utils/auth.js';
import { formatDate } from '../utils/format.js';

const NOT_FOUND_MESSAGE = '문서를 찾을 수 없습니다. 삭제되었거나 주소가 잘못되었습니다.';

// 주소의 문서 번호가 숫자가 아니거나(400) 없는 문서(404)면 같은 안내를 보여 준다
function toLoadErrorMessage(error) {
  return error.status === 404 || error.status === 400 ? NOT_FOUND_MESSAGE : error.message;
}

function splitKeywords(keywords) {
  return (keywords ?? '')
    .split(',')
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

// UC-06 · F-02: 요약·키워드(AI 생성 표시)와 조각 목록.
// 관리자는 요약·키워드를 고칠 수 있다(F-02, AI 재호출 없음). F-04: 분류·태그 표시, 관리자는 지정.
export default function DocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useAuth();
  const [document, setDocument] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState('');
  const [keywordsDraft, setKeywordsDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [chunksOpen, setChunksOpen] = useState(false);

  useEffect(() => {
    if (!/^\d+$/.test(id)) {
      setError(NOT_FOUND_MESSAGE);
      return;
    }
    fetchDocument(id)
      .then(setDocument)
      .catch((e) => setError(toLoadErrorMessage(e)));
  }, [id]);

  // 브라우저 탭·방문 기록에서 문서를 구분할 수 있게 탭 제목에 문서 이름을 넣는다
  const title = document?.title;
  useEffect(() => {
    if (!title) {
      return undefined;
    }
    const previousTitle = window.document.title;
    window.document.title = `${title} · AKAI`;
    return () => {
      window.document.title = previousTitle;
    };
  }, [title]);

  const startEditing = () => {
    setSummaryDraft(document.summary ?? '');
    setKeywordsDraft(document.keywords ?? '');
    setSaveError('');
    setSaved(false);
    setEditing(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!summaryDraft.trim()) {
      setSaveError('요약을 입력하세요.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      setDocument(await updateSummary(id, summaryDraft.trim(), keywordsDraft));
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setSaveError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const message =
      `‘${document.title}’ 문서를 삭제할까요?\n` +
      `조각 ${document.chunks.length}개와 요약도 함께 삭제되며 되돌릴 수 없습니다.`;
    if (!window.confirm(message)) {
      return;
    }
    try {
      await deleteDocument(id);
      navigate('/documents');
    } catch (e) {
      setError(e.message);
    }
  };

  const backLink = (
    <p className="back-link">
      <Link to="/documents">문서 목록으로</Link>
    </p>
  );

  if (error) {
    return (
      <section>
        {backLink}
        <p className="error" role="alert">
          {error}
        </p>
      </section>
    );
  }
  if (!document) {
    return (
      <section>
        {backLink}
        <p>불러오는 중...</p>
      </section>
    );
  }

  const keywords = splitKeywords(document.keywords);
  const isTxt = document.fileType === 'TXT';
  // 파일 이름이 제목과 같으면(제목 + 확장자) 메타 줄에서 되풀이하지 않는다
  const showFileName = !document.fileName?.startsWith(document.title);

  return (
    <section>
      {backLink}
      <div className="page-head">
        <h1>{document.title}</h1>
        {isAdmin && (
          <button type="button" className="danger" onClick={handleDelete}>
            문서 삭제
          </button>
        )}
      </div>
      <p className="muted">
        {showFileName && `${document.fileName} · `}
        {document.fileType} · 등록 {formatDate(document.createdAt)}
      </p>

      <section className="ai-summary" aria-labelledby="summary-heading">
        <div className="section-head">
          <h2 id="summary-heading">요약</h2>
          {document.aiGenerated && <AiBadge />}
          {document.summary && !document.aiGenerated && (
            <span className="edited-badge">관리자 수정</span>
          )}
          {isAdmin && !editing && (
            <button type="button" className="ghost small-button" onClick={startEditing}>
              요약 수정
            </button>
          )}
        </div>
        <p className="success-inline" role="status">
          {saved && '요약을 저장했습니다.'}
        </p>

        {editing ? (
          <form className="form summary-form" onSubmit={handleSave}>
            <label>
              요약
              <textarea
                value={summaryDraft}
                onChange={(event) => setSummaryDraft(event.target.value)}
                rows={6}
              />
            </label>
            <label>
              키워드 (쉼표로 구분)
              <input
                value={keywordsDraft}
                onChange={(event) => setKeywordsDraft(event.target.value)}
              />
            </label>
            <div className="button-row">
              <button type="submit" disabled={saving}>
                {saving ? '저장 중...' : '저장'}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                취소
              </button>
            </div>
            {saveError && <p className="error">{saveError}</p>}
          </form>
        ) : (
          <>
            {document.summary ? (
              <p className="ai-summary-text">{document.summary}</p>
            ) : (
              <p className="muted">요약이 없습니다. (OpenAI 키가 없거나 요약 생성에 실패)</p>
            )}

            <h3 className="ai-summary-label">키워드</h3>
            {keywords.length > 0 ? (
              <ul className="keyword-list">
                {keywords.map((keyword) => (
                  <li key={keyword} className="keyword-chip">
                    {keyword}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">없음</p>
            )}
          </>
        )}
      </section>

      <h2>분류·태그</h2>
      <p>
        {document.category?.name ?? <span className="muted">미분류</span>}{' '}
        {document.tags.length > 0 ? (
          <TagChips tags={document.tags} />
        ) : (
          <span className="muted">· 태그 없음</span>
        )}
      </p>
      {isAdmin && location.state?.classificationFailed && (
        <p className="error">
          문서는 저장됐지만 분류·태그를 지정하지 못했습니다. 아래에서 다시 저장하세요.
        </p>
      )}
      {isAdmin && (
        <ClassificationForm
          key={document.id}
          document={document}
          onSaved={(savedDocument) => setDocument(savedDocument)}
        />
      )}

      <h2>원문</h2>
      {/* 요약을 먼저 읽게 원문 조각은 접어 둔다 */}
      <details className="chunk-details" onToggle={(event) => setChunksOpen(event.target.open)}>
        <summary>
          원문 조각 {document.chunks.length}개 {chunksOpen ? '접기' : '보기'}
        </summary>
        <ol className="chunks">
          {document.chunks.map((chunk) => (
            <li key={chunk.seq}>
              <div className="muted">
                {/* TXT는 쪽 구분이 없어 전체를 1쪽으로 저장하므로 쪽을 보이지 않는다 */}
                {isTxt ? `#${chunk.seq}` : `${chunk.pageNo}쪽 · #${chunk.seq}`}
              </div>
              <p className="chunk-content">{chunk.content}</p>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
