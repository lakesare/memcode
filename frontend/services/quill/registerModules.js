import Quill from 'quill';

import moduleHoverResize from './moduleHoverResize';
Quill.register('modules/resize', moduleHoverResize);

import moduleDropOrPasteImage from './moduleDropOrPasteImage';
Quill.register('modules/moduleDropOrPasteImage', moduleDropOrPasteImage);

import moduleFormulaEditor from './moduleFormulaEditor';
Quill.register('modules/formulaEditor', moduleFormulaEditor);

import moduleClipboardWithLatex from './moduleClipboardWithLatex';
Quill.register('modules/clipboard', moduleClipboardWithLatex, true);

import './copyReadonlyFormulas';
