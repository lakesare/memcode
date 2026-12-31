import Quill from 'quill';

const { Attributor, Scope } = Quill.import('parchment');

class Quote extends Attributor {
  add(node) {
    node.setAttribute(this.keyName, 'true');
    return true;
  }

  value(node) {
    return node.getAttribute(this.keyName) === 'true';
  }
}

export default new Quote('blockquote', 'data-quote', { scope: Scope.BLOCK });
