import Highlighted from './Highlighted.jsx';
import { extractTerms } from '../utils/highlight.js';

const PREVIEW_LENGTH = 160;
const LEAD = 40;
// 답변에 나온 수치가 원문에 있으면 그 구간이 답의 근거일 가능성이 가장 높다
const ANSWER_NUMBER_WEIGHT = 30;
// 질문 단어는 원문에 드물게 나올수록 무겁게 본다 ("연구비"보다 "회의비")
const TERM_WEIGHT = 10;

// 답변 속 수치 표현(예: "3만 원", "3일", "20%", "제20조")
const NUMBER_PATTERN =
  /\d[\d,.]*\s*(?:만|천|억)?\s*(?:원|%|개월|학기|학점|시간|일|년|주|명|회|건|배|분|조|항)?/gu;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 단위가 붙은 수치이거나 두 자리 이상인 수만 쓴다. 한 자리 수만으로는 아무 데나 걸린다
function extractAnswerNumbers(answer) {
  if (!answer) {
    return [];
  }
  const numbers = new Set();
  (answer.match(NUMBER_PATTERN) ?? []).forEach((raw) => {
    const compact = raw.replace(/\s+/g, '').replace(/[.,]$/, '');
    if (/\D/.test(compact.replace(/[.,]/g, '')) || compact.length >= 2) {
      numbers.add(compact);
    }
  });
  return [...numbers];
}

// 원문에서 수치를 찾는 정규식. 띄어쓰기 차이("3만원"/"3만 원")는 무시하고, "30만"의 "0만"은 걸리지 않게 한다
function numberMatcher(number) {
  const pattern = [...number].map(escapeRegExp).join('\\s*');
  return new RegExp(`(?<![\\d.,])${pattern}`, 'gu');
}

function findHits(content, terms, numbers) {
  const lower = content.toLowerCase();
  const hits = [];
  terms.forEach((term) => {
    const found = [];
    for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length)) {
      found.push(at);
    }
    found.forEach((at) => hits.push({ at, key: term, weight: TERM_WEIGHT / found.length }));
  });
  numbers.forEach((number) => {
    for (const match of content.matchAll(numberMatcher(number))) {
      hits.push({ at: match.index, key: `#${number}`, weight: ANSWER_NUMBER_WEIGHT });
    }
  });
  return hits;
}

// 답변의 수치와 드문 질문 단어가 모인 구간을 골라 원문 일부를 보여 준다. 없으면 앞부분.
function makePreview(content, terms, answer) {
  const hits = findHits(content, terms, extractAnswerNumbers(answer));
  let bestStart = 0;
  let bestScore = 0;
  hits.forEach(({ at }) => {
    const windowStart = Math.max(0, at - LEAD);
    const windowEnd = windowStart + PREVIEW_LENGTH;
    const inside = hits.filter((hit) => hit.at >= windowStart && hit.at < windowEnd);
    const weights = new Map(inside.map((hit) => [hit.key, hit.weight]));
    const score =
      [...weights.values()].reduce((sum, weight) => sum + weight, 0) + inside.length * 0.1;
    if (score > bestScore) {
      bestScore = score;
      bestStart = windowStart;
    }
  });
  const end = Math.min(content.length, bestStart + PREVIEW_LENGTH);
  return `${bestStart > 0 ? '…' : ''}${content.slice(bestStart, end)}${end < content.length ? '…' : ''}`;
}

export default function EvidenceCard({
  id,
  index,
  documentTitle,
  pageNo,
  content,
  question,
  answer,
  onOpen,
}) {
  const terms = extractTerms(question);
  const preview = makePreview(content, terms, answer);

  return (
    <button
      id={id}
      type="button"
      className="evidence-card"
      onClick={onOpen}
      aria-label={`근거 ${index}, ${documentTitle} ${pageNo}쪽, 원문 보기`}
    >
      <span className="evidence-title">
        <span className="evidence-number" aria-hidden="true">
          {index}
        </span>
        <span className="evidence-document">{documentTitle}</span>
        <span className="evidence-page">{pageNo}쪽</span>
      </span>
      <span className="evidence-preview">
        <Highlighted text={preview} terms={terms} />
      </span>
      <span className="evidence-more">원문 전체 보기</span>
    </button>
  );
}
