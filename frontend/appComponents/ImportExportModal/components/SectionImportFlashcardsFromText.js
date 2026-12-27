import api from '~/api';
import Loading from '~/components/Loading';
import instructionsForLLM from '~/../services/instructionsForLLM';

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

  renderPasteFlashcards = () =>
    <div className="paste-flashcards">
      <textarea
        placeholder="Paste your flashcards here"
        onChange={this.uiSetAndValidateNewFlashcards}
      />
    </div>

  renderCreateFlashcardsButton = () => (
    this.state.flashcardsToBeImported.length > 0 ?
      <button
        className="create-flashcards-button button -pink"
        type="button"
        onClick={this.apiImportFlashcards}
      >
        Create {this.state.flashcardsToBeImported.length} flashcards
      </button> :
      <button
        className="create-flashcards-button button -pink -disabled"
        type="button"
      >Create flashcards</button>
  )

  renderParsingErrors = () => {
    if (this.state.parsingErrors.length === 0) return null;
    const n = this.state.parsingErrors.length;
    return (
      <div className="parsing-errors">
        <h3 style={{ color: '#d32f2f', fontSize: '16px', marginBottom: '10px', marginTop: '10px', fontWeight: 'bold' }}>
          ⚠️ Couldn't parse some lines ({n === 1 ? "1 line" : `${n} lines`})
        </h3>
        <ul style={{ listStyle: 'none' }}>
          {this.state.parsingErrors.map((error, index) => (
            <li key={index} style={{
              color: '#d32f2f',
              marginBottom: '4px'
            }}>
              Line {error.lineNumber} (<span style={{ color: 'white' }}>"{error.truncatedLine}"</span>): {error.message}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  renderInstructions = () =>
    <article className="instructions">
      <div className="first-column">
        <p>
          <b>Create flashcards</b><br/>
          In bulk by pasting their html below. Useful for asking your LLM to create flashcards.<br/>
        </p>
        <p>
          <b>Format expected</b><br/>
          type of a flashcard ||| question ||| answer
        </p>
        <p>
          <b>A type of a flashcard</b><br/>
          To create a question-answer flashcard, write "question-answer ||| ... ||| ...".<br/>
          To create a fill-in-answer flashcard, write "cloze-deletion ||| ... ||| ...".
        </p>
        <p>
          <b>Instructions for LLM</b><br/>
          Click <button
            type="button"
            className={`copy-instructions-button ${this.state.instructionsCopied ? '-copied' : ''}`}
            onClick={this.copyLLMInstructionsToClipboard}
            style={{
              background: this.state.instructionsCopied ? '#4caf50' : '#007bff',
              color: 'white',
              border: 'none',
              padding: '0px 8px',
              borderRadius: '3px',
              cursor: 'pointer',
              fontSize: '12px',
              transition: 'all 0.2s ease'
            }}
          >
            {this.state.instructionsCopied ? '✓ Copied!' : 'here'}
          </button> to copy.
        </p>
      </div>

      <div className="second-column">
        <b>Example of valid text to insert</b>
        <textarea value={
`cloze-deletion  ||| Penicillin was discovered by Alexander <mark class="answer">Fleming</mark> in 1928. |||
question-answer ||| What was the first antibiotic? ||| Penicillin.
question-answer ||| What are antibiotics <i>only</i> effective against? ||| Bacteria.`}
readOnly
/>
      </div>
    </article>

  render = () =>
    <section className="import-flashcards -text">
      <h2 className="title">Create flashcards from text</h2>

      {this.renderInstructions()}

      {this.renderPasteFlashcards()}
      {this.renderParsingErrors()}
      {this.renderCreateFlashcardsButton()}

      <Loading spe={this.state.speImport}/>

    </section>
}

export default SectionImportFlashcardsFromText;
