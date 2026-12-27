import api from '~/api';
import Icon from '~/components/Icon';
import Loading from '~/components/Loading';
import instructionsForLLM from '~/../services/instructionsForLLM';

const example = [
  'question-answer ||| What was the first antibiotic? ||| Penicillin.',
  'cloze-deletion ||| Penicillin was discovered by <mark class="answer">Fleming</mark>. ||| In 1928.'
];

class SectionImportFlashcardsFromText extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    MyActions: PropTypes.object.isRequired,
    onProblemsImported: PropTypes.func,
    closeModal: PropTypes.func
  }

  state = {
    flashcardsToBeImported: [],
    speImport: {},
    parsingErrors: [],
    instructionsCopied: false
  }

  apiImportFlashcards = () =>
    api.post.ProblemApi.createMany(
      (spe) => this.setState({ speImport: spe }),
      {
        courseId: this.props.courseId,
        problems: this.state.flashcardsToBeImported
      }
    )
      .then(async (response) => {
        // Update global state with newly created problems
        if (response && response.createdProblemIds) {
          response.createdProblemIds.forEach((problemId) => {
            this.props.MyActions.createProblem(this.props.courseId, problemId);
          });
        }

        // Refresh page state and wait for it to complete
        if (this.props.onProblemsImported) {
          await this.props.onProblemsImported();
        }

        // Close modal immediately after page refresh completes
        if (this.props.closeModal) {
          this.props.closeModal();
        }

        this.setState({ flashcardsToBeImported: [] });
      })

  copyLLMInstructionsToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(instructionsForLLM);
      this.setState({ instructionsCopied: true });

      // Reset the copied state after 2 seconds
      setTimeout(() => {
        this.setState({ instructionsCopied: false });
      }, 2000);
    } catch (err) {
      console.error('Failed to copy instructions to clipboard:', err);
    }
  }

  uiSetAndValidateNewFlashcards = (event) => {
    const inputText = event.target.value.trim();
    const flashcardsToBeImported = [];
    const parsingErrors = [];

    if (!inputText) {
      this.setState({ flashcardsToBeImported: [], parsingErrors: [] });
      return;
    }

    // Split by lines and filter out empty lines
    const lines = inputText.split('\n').filter(line => line.trim());

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNumber = i + 1;
      const truncatedLine = line.length > 50 ? line.substring(0, 50) + '...' : line;

      // Split by ||| separator
      const parts = line.split('|||').map(part => part.trim());

      if (parts.length !== 3) {
        parsingErrors.push({
          lineNumber,
          truncatedLine,
          message: `Invalid format - expected 3 parts separated by '|||', found ${parts.length}`
        });
        continue;
      }

      const [cardType, question, answer] = parts;

      // Check for empty card type only
      if (!cardType) {
        parsingErrors.push({
          lineNumber,
          truncatedLine,
          message: 'Card type cannot be empty'
        });
        continue;
      }

      if (cardType === 'cloze-deletion') {
        flashcardsToBeImported.push({
          type: 'inlinedAnswers',
          content: {
            content: question,
            explanation: answer
          }
        });
      } else if (cardType === 'question-answer') {
        flashcardsToBeImported.push({
          type: 'separateAnswer',
          content: {
            content: question,
            answer: answer
          }
        });
      } else {
        parsingErrors.push({
          lineNumber,
          truncatedLine,
          message: `Unknown card type '${cardType}'. Expected 'cloze-deletion' or 'question-answer'`
        });
      }
    }

    this.setState({ flashcardsToBeImported, parsingErrors });
  }

  renderExample = () =>
    <div className="example">
      <h3>Example</h3>
      <div className="lines">
        {/* [claude comment] <wbr/> lets a line also break after an html tag, not only at spaces */}
        {example.map((line) => <code key={line}>{line.split(/(?<=>)/).map((part) => <React.Fragment key={part}>{part}<wbr/></React.Fragment>)}</code>)}
      </div>
      <button type="button" className="copy-instructions-button" onClick={this.copyLLMInstructionsToClipboard}>
        <Icon name="content_copy"/>
        {this.state.instructionsCopied ? 'Copied' : 'Copy instructions for an LLM'}
      </button>
    </div>

  renderPasteFlashcards = () =>
    <div className="paste-flashcards">
      <h3><label htmlFor="flashcards-to-import">Your flashcards</label></h3>
      <textarea
        id="flashcards-to-import"
        placeholder="Paste them here, one per line"
        onChange={this.uiSetAndValidateNewFlashcards}
      />
    </div>

  renderParsingErrors = () => {
    const n = this.state.parsingErrors.length;
    if (n === 0) return null;
    return <div className="parsing-errors">
      <p>{n === 1 ? '1 line isn\'t a flashcard yet:' : `${n} lines aren't flashcards yet:`}</p>
      <ul>
        {this.state.parsingErrors.map((error) =>
          <li key={error.lineNumber}>Line {error.lineNumber} (<b>"{error.truncatedLine}"</b>): {error.message}</li>
        )}
      </ul>
    </div>;
  }

  renderCreateFlashcardsButton = () => {
    const n = this.state.flashcardsToBeImported.length;
    const ifCreating = this.state.speImport.status === 'request';
    return <div className="save-row">
      <button
        className="button -purple -move-up-on-hover save-button"
        type="button"
        disabled={n === 0 || ifCreating}
        onClick={this.apiImportFlashcards}
      >
        {ifCreating ? 'Creating...' : n === 0 ? 'Create flashcards' : `Create ${n} ${n === 1 ? 'flashcard' : 'flashcards'}`}
      </button>
    </div>;
  }

  render = () =>
    <section className="import-from-text">
      {this.renderExample()}
      {this.renderPasteFlashcards()}
      {this.renderParsingErrors()}
      {this.renderCreateFlashcardsButton()}
      <Loading enabledStatuses={['failure']} spe={this.state.speImport}/>
    </section>
}

export default SectionImportFlashcardsFromText;
