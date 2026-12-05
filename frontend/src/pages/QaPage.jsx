import { useState } from 'react';
import AnswerCard from '../components/AnswerCard.jsx';
import EvidenceModal from '../components/EvidenceModal.jsx';
import { askQuestion } from '../api/questions.js';

// UC-07 · F-03: 질문 → 답변(AI 생성 표시) + 근거 카드. 근거를 누르면 원문 팝업(UC-08).
// 서버(QaService.MAX_QUESTION_LENGTH)와 같은 한도
const MAX_QUESTION_LENGTH = 1000;

export default function QaPage() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const [openEvidence, setOpenEvidence] = useState(null);

  const submit = async (text) => {
    if (!text) {
      setError('질문을 입력하세요.');
      return;
    }
    if (text.length > MAX_QUESTION_LENGTH) {
      setError(`질문은 ${MAX_QUESTION_LENGTH}자 이내로 입력하세요.`);
      return;
    }
    setAsking(true);
    setError('');
    setFailedQuestion('');
    try {
      setResult(await askQuestion(text));
    } catch (e) {
      // 실패한 질문 아래에 이전 질문의 답이 남지 않게 한다
      setResult(null);
      setError(e.message);
      setFailedQuestion(text);
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submit(question.trim());
  };

  // 다시 입력하기 시작하면 지난 오류 안내는 지운다
  const handleChange = (event) => {
    setQuestion(event.target.value);
    if (error) {
      setError('');
      setFailedQuestion('');
    }
  };

  // 화면 낭독기에 진행 상태와 결과를 알린다 (오류는 role="alert"가 알린다)
  let statusMessage = '';
  if (asking) {
    statusMessage = '답변을 찾는 중입니다.';
  } else if (result) {
    statusMessage = result.found
      ? `답변을 찾았습니다. 근거 ${result.evidences.length}건.`
      : '문서에서 찾을 수 없음.';
  }

  return (
    <section>
      <h1 className="page-title">질문하기</h1>
      <p className="muted">
        올라온 문서에 적힌 내용만으로 답합니다. 근거가 없으면 답하지 않습니다.
      </p>

      <form className="qa-form" onSubmit={handleSubmit}>
        <label htmlFor="question" className="visually-hidden">
          질문
        </label>
        <textarea
          id="question"
          value={question}
          onChange={handleChange}
          placeholder="예: 휴학은 최대 몇 학기까지 가능한가요?"
          rows={2}
        />
        <div className="qa-form-footer">
          <span className="muted small">
            {question.length} / {MAX_QUESTION_LENGTH}
          </span>
          <button type="submit" disabled={asking}>
            {asking ? '답변 찾는 중...' : '질문하기'}
          </button>
        </div>
      </form>

      <p className="visually-hidden" aria-live="polite">
        {statusMessage}
      </p>

      {error && (
        <div className="error" role="alert">
          {error}
          {failedQuestion && (
            <button
              type="button"
              className="ghost retry"
              onClick={() => submit(failedQuestion)}
              disabled={asking}
            >
              다시 시도
            </button>
          )}
        </div>
      )}

      {result && <AnswerCard answer={result} onOpenEvidence={setOpenEvidence} />}

      {openEvidence && (
        <EvidenceModal evidence={openEvidence} onClose={() => setOpenEvidence(null)} />
      )}
    </section>
  );
}
