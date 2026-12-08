// AI가 만든 요약·키워드·답변에 붙이는 표시
export default function AiBadge({ label = 'AI 생성' }) {
  return <span className="ai-badge">{label}</span>;
}
