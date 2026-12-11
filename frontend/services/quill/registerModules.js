import Quill from 'quill';

const icons = Quill.import('ui/icons');
icons.clean = '<svg viewbox="0 0 18 18"><path class="ql-fill" d="M3 11 L6.2 7.8 L10.2 11.8 L7 15 Z"/><path class="ql-stroke" d="M7 15 L3 11 L11 3 L15 7 Z"/><line class="ql-stroke" x1="10" x2="15" y1="15" y2="15"/></svg>';
icons.formula = '<svg viewbox="0 0 18 18"><path class="ql-stroke" d="M13 4 H5 L9.5 9 L5 14 H13"/></svg>';

import moduleHoverResize from './moduleHoverResize';
Quill.register('modules/resize', moduleHoverResize);

import moduleDropOrPasteImage from './moduleDropOrPasteImage';
Quill.register('modules/moduleDropOrPasteImage', moduleDropOrPasteImage);

import moduleFormulaEditor from './moduleFormulaEditor';
Quill.register('modules/formulaEditor', moduleFormulaEditor);

import moduleClipboardWithLatex from './moduleClipboardWithLatex';
Quill.register('modules/clipboard', moduleClipboardWithLatex, true);

import './copyReadonlyFormulas';
import './copyImages';
