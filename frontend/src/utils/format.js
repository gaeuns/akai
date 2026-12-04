export function formatDateTime(value) {
  return value ? new Date(value).toLocaleString('ko-KR') : '';
}

// 목록처럼 시각까지 필요 없는 곳: "2026. 11. 24."
export function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('ko-KR') : '';
}
