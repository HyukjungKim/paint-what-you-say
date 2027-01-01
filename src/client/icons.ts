/** 연필로 그은 듯한 24칸짜리 아이콘 */
const PATHS: Record<string, string> = {
  left: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14',
  right: 'M19 5v5h-5M18.5 10A7.5 7.5 0 1 0 19 14',
  smaller: 'M6 12h12',
  bigger: 'M6 12h12M12 6v12',
  back: 'M4 4h11v11H4zM19 9v10H9M12 7v5M9.500 10l2.500 2.500 2.500-2.500',
  front: 'M9 9h11v11H9zM5 15V5h10M14.500 17v-5M12 14l2.500-2.500 2.500 2.500',
  copy: 'M8 8h12v12H8zM5 16H4V4h12v1M14 11v6M11 14h6',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  eraser: 'M8 19L3.500 14.500 13 5l7 7-7 7zM8.500 9.500l7 7M7 19h13',
  sound: 'M4 9.500h3.500L13 5v14l-5.500-4.500H4zM16.500 9q2 3 0 6M19 6.500q4 5.500 0 11',
  silent: 'M4 9.500h3.500L13 5v14l-5.500-4.500H4zM16.500 9.500l5 5M21.500 9.500l-5 5',
  undo: 'M8 5L4 9l4 4M4 9h9a6 6 0 0 1 0 11H9',
};
export const icon = (id: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[id]}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
