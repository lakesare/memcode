const imageOfSelection = (selection) => {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const ancestor = range.commonAncestorContainer;
  const element = ancestor.nodeType === Node.ELEMENT_NODE ? ancestor : ancestor.parentElement;
  if (!element || !element.closest('.ql-editor')) return null;
  const contents = range.cloneContents();
  const images = contents.querySelectorAll('img');
  const text = contents.textContent.replace(/[\uFEFF\s]/g, '');
  return images.length === 1 && text === '' ? images[0] : null;
};

const pngOf = async (src) => {
  const response = await fetch(src, { mode: 'cors', cache: 'no-store' });
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("Couldn't make a png"))), 'image/png'));
};

const onCopy = (event) => {
  const image = imageOfSelection(document.getSelection());
  if (!image || !event.clipboardData || !navigator.clipboard?.write || !window.ClipboardItem) return;
  event.preventDefault();
  event.stopPropagation();
  event.clipboardData.setData('text/html', image.outerHTML);
  event.clipboardData.setData('text/plain', image.src);
  navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(image.src) })]).catch((error) => console.log(error));
};

document.addEventListener('copy', onCopy, true);
