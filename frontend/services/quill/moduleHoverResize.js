import Quill from 'quill';
import ImageResize from 'quill-resize-module';

class HoverResize extends ImageResize {
  dragging = false;

  constructor(quill, options) {
    super(quill, options);
    this.quill.root.addEventListener('mouseover', this.onMouseOver);
    this.quill.container.addEventListener('mouseout', this.onMouseOut);
    this.quill.container.addEventListener('mousedown', this.onHandleMousedown, true);
  }

  onMouseOver = (event) => {
    if (event.buttons !== 0 || this.dragging || !this.quill.isEnabled()) return;
    const blot = Quill.find(event.target);
    if (blot) this.judgeShow(blot, event.target);
  }

  onMouseOut = (event) => {
    if (!this.activeEle || this.dragging || this.isOverImageOrHandles(event.relatedTarget)) return;
    this.hide();
  }

  onHandleMousedown = (event) => {
    if (!event.target.classList || !event.target.classList.contains('ql-resize-handle')) return;
    event.preventDefault();
    this.dragging = true;
    window.addEventListener('mouseup', this.onDragEnd, true);
  }

  onDragEnd = (event) => {
    window.removeEventListener('mouseup', this.onDragEnd, true);
    this.dragging = false;
    setTimeout(() => {
      if (this.activeEle && !this.isOverImageOrHandles(document.elementFromPoint(event.clientX, event.clientY))) this.hide();
    });
  }

  handleClick(event) {
    super.handleClick(event);
    if (this.activeEle && event.target === this.activeEle && this.blot && this.quill.isEnabled()) {
      this.quill.setSelection(this.quill.getIndex(this.blot), 1, Quill.sources.USER);
    }
  }

  isOverImageOrHandles = (element) =>
    !!element && (element === this.activeEle || (!!this.overlay && this.overlay.contains(element)))

  showOverlay() {
    if (this.overlay) this.hideOverlay();
    this.overlay = document.createElement('div');
    this.overlay.className = 'ql-resize-overlay';
    this.quill.container.appendChild(this.overlay);
    this.hideProxy = () => {
      if (this.activeEle) this.hide();
    };
    this.quill.root.addEventListener('input', this.hideProxy, true);
    this.updateOverlayPositionProxy = this.updateOverlayPosition.bind(this);
    this.quill.root.addEventListener('scroll', this.updateOverlayPositionProxy);
    this.repositionElements();
  }
}

export default HoverResize;
