export interface EditHistory {
  history: string[];
  index: number;
  value: string;
}
export function appendEdit(previous: EditHistory, value: string): EditHistory {
  if (value === previous.value) return previous;
  const history = [
    ...previous.history.slice(0, previous.index + 1),
    value,
  ].slice(-100);
  return { value, history, index: history.length - 1 };
}
export function moveEdit(previous: EditHistory, delta: number): EditHistory {
  const index = Math.max(
    0,
    Math.min(previous.history.length - 1, previous.index + delta),
  );
  return { ...previous, index, value: previous.history[index] };
}
