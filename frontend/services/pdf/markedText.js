const PASSAGE_MAX_CHARS = 600;

// [claude comment] the page's text lines joined in reading order, with where each line starts in the joined text - a hyphen at a line's end joins the word back together
const joinLines = (lines) => {
  let text = '';
  const starts = [];
  lines.forEach((line) => {
    if (text.endsWith('-') && /^\p{Ll}/u.test(line.str)) {
      text = text.slice(0, -1);
    } else if (text) {
      text += ' ';
    }
    starts.push(text.length);
    text += line.str;
  });
  return { text, starts };
};

const ifUnderMark = (line, highlight) => {
  const xs = highlight.points.map((point) => point[0]);
  const ys = highlight.points.map((point) => point[1]);
  const reach = Math.max(highlight.width / 2, line.height / 2);
  return line.x1 > Math.min(...xs) && line.x0 < Math.max(...xs) &&
    line.yCenter >= Math.min(...ys) - reach && line.yCenter <= Math.max(...ys) + reach;
};

const WORD_CHAR = /[\p{L}\p{N}'’-]/u;

// [claude comment] the character range of a line the stroke covers (using the stroke's points level with that line, so a stroke over several lines starts and ends where it really does), with a word cut at an edge kept only when over half of it is covered
const coveredRange = (line, highlight) => {
  const level = highlight.points.filter((point) => Math.abs(point[1] - line.yCenter) <= Math.max(highlight.width, line.height));
  const xs = (level.length ? level : highlight.points).map((point) => point[0]);
  const length = line.str.length;
  const toIndex = (x) => Math.max(0, Math.min(length, Math.round((x - line.x0) / Math.max(1e-6, line.x1 - line.x0) * length)));
  let from = toIndex(Math.min(...xs));
  let to = toIndex(Math.max(...xs));
  let wordStart = from;
  while (wordStart > 0 && WORD_CHAR.test(line.str[wordStart - 1])) wordStart--;
  let wordEnd = from;
  while (wordEnd < length && WORD_CHAR.test(line.str[wordEnd])) wordEnd++;
  from = from - wordStart <= (wordEnd - wordStart) / 2 ? wordStart : wordEnd;
  wordStart = to;
  while (wordStart > 0 && WORD_CHAR.test(line.str[wordStart - 1])) wordStart--;
  wordEnd = to;
  while (wordEnd < length && WORD_CHAR.test(line.str[wordEnd])) wordEnd++;
  to = wordEnd - to <= (wordEnd - wordStart) / 2 ? wordEnd : wordStart;
  return { from, to: Math.max(from, to) };
};

// [claude comment] { marked, passage } for a stroke on a page: the words under it, and the sentence(s) around them for the meaning they have there; null when the page has no text under the stroke (a scan without a text layer)
const markedTextOf = (lines, highlight) => {
  const usable = lines.filter((line) => line.str && line.str.trim());
  const { text, starts } = joinLines(usable);
  const covered = usable.map((line, index) => ({ line, index })).filter(({ line }) => ifUnderMark(line, highlight));
  if (covered.length === 0) return null;

  const first = covered[0];
  const last = covered[covered.length - 1];
  const start = starts[first.index] + coveredRange(first.line, highlight).from;
  const end = starts[last.index] + coveredRange(last.line, highlight).to;
  const marked = text.slice(start, end).replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!marked) return null;

  const sentenceStart = Math.max(start - PASSAGE_MAX_CHARS / 2, text.slice(0, start).search(/[^.!?…]*$/));
  const afterEnd = text.slice(end).search(/[.!?…](\s|$)/);
  const sentenceEnd = Math.min(end + PASSAGE_MAX_CHARS / 2, afterEnd === -1 ? text.length : end + afterEnd + 1);
  const passage = text.slice(Math.max(0, sentenceStart), sentenceEnd).replace(/\s+/g, ' ').trim();
  return { marked, passage };
};

export { markedTextOf };
export default markedTextOf;
