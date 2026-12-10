const ifMac = /Mac|iPhone|iPad/.test(navigator.platform);

const kindOf = (char) => {
  if (char !== '\n' && /\s/.test(char)) {
    return 'space';
  } else if (/[\p{L}\p{M}\p{N}]/u.test(char)) {
    return 'word';
  } else {
    return 'single';
  }
};

const kindAt = (text, i) => {
  const code = text.charCodeAt(i);
  const start = code >= 0xDC00 && code <= 0xDFFF && i > 0 ? i - 1 : i;
  return kindOf(String.fromCodePoint(text.codePointAt(start)));
};

const textOf = (quill) =>
  quill.getContents().ops.map((op) => (typeof op.insert === 'string' ? op.insert : '￼')).join('');

const nextStop = (text, index, direction) => {
  if (direction === 'right') {
    if (index >= text.length - 1) return index;
    const kind = kindAt(text, index);
    if (kind === 'single') return index + (text.codePointAt(index) > 0xFFFF ? 2 : 1);
    let i = index;
    while (i < text.length - 1 && kindAt(text, i) === kind) i++;
    return i;
  } else {
    if (index <= 0) return index;
    const kind = kindAt(text, index - 1);
    if (kind === 'single') return index - (index >= 2 && text.codePointAt(index - 2) > 0xFFFF ? 2 : 1);
    let i = index;
    while (i > 0 && kindAt(text, i - 1) === kind) i--;
    return i;
  }
};

const indexAt = (quill, node, offset) => {
  const range = document.createRange();
  range.setStart(node, offset);
  const normalized = quill.selection.normalizeNative(range);
  return normalized ? quill.selection.normalizedToRange(normalized).index : null;
};

const wordJumpKey = (quill) => (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const ifWordModifier = ifMac ?
    event.altKey && !event.ctrlKey && !event.metaKey :
    event.ctrlKey && !event.altKey && !event.metaKey;
  if (!ifWordModifier || !quill.isEnabled() || !quill.root.contains(event.target)) return;

  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const focusIndex = indexAt(quill, focusNode, focusOffset);
  if (focusIndex === null) return;

  event.preventDefault();
  event.stopPropagation();

  const index = nextStop(textOf(quill), focusIndex, event.key === 'ArrowRight' ? 'right' : 'left');
  const [node, offset] = quill.selection.rangeToNative({ index, length: 0 });
  if (event.shiftKey) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, node, offset);
  } else {
    selection.collapse(node, offset);
  }
  quill.selection.update('user');
  quill.scrollSelectionIntoView();
};

export default wordJumpKey;
