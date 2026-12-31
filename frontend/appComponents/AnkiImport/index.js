import api from '~/api';
import FileDropArea from '~/components/FileDropArea';
import ProgressBar from '~/components/ProgressBar';
import pluralize from '~/services/pluralize';
import analytics from '~/services/analytics';
import ankiNoteToProblem, { imageNamesIn } from '~/services/anki/ankiNoteToProblem';

import css from './index.scss';

// [claude comment] ProblemApi.createMany adds flashcards one by one, so big decks go in parts - one request stays well under Heroku's 30s timeout
const nOfFlashcardsPerRequest = 200;

const uploadImage = async (blob, name) => {
  const formData = new FormData();
  formData.append('file', blob, name);
  const response = await fetch('/api/files/upload', { method: 'POST', body: formData });
  if (!response.ok) throw new Error('Upload failed');
  return (await response.json()).url;
};

const runInParallel = (items, nOfWorkers, doItem) => {
  const itemsLeft = [...items];
  const work = async () => {
    while (itemsLeft.length > 0) {
      await doItem(itemsLeft.shift());
    }
  };
  return Promise.all(Array.from({ length: nOfWorkers }, work));
};

// [claude comment] the media file an image's src points to - Anki writes the name as it is, though some decks url-encode it
const mediaNameOf = (deck, src) => {
  if (!src) return null;
  if (deck.mediaNames.has(src)) return src;
  try {
    const decoded = decodeURIComponent(src);
    return deck.mediaNames.has(decoded) ? decoded : null;
  } catch {
    return null;
  }
};

class AnkiImport extends React.Component {
  static propTypes = {
    // [claude comment] the course the flashcards go into - without one, a new course named after the deck gets created
    courseId:   PropTypes.number,
    // [claude comment] ({ courseId, createdProblemIds }) once every flashcard is in
    onImported: PropTypes.func.isRequired
  }

  state = {
    status:   'idle', // 'idle' | 'reading' | 'ready' | 'importing' | 'failed'
    // [claude comment] what readApkg() read, plus { title, imageNames, nOfFlashcards }
    deck:     null,
    progress: null,
    error:    null
  }

  readFile = async (file) => {
    this.setState({ status: 'reading', error: null });
    try {
      const { default: readApkg } = await import('~/services/anki/readApkg');
      const deck = await readApkg(file);
      const imageNames = [...new Set(deck.notes.flatMap((note) => imageNamesIn(note.fields)))]
        .map((src) => mediaNameOf(deck, src))
        .filter(Boolean);
      this.setState({
        status: 'ready',
        deck: {
          ...deck,
          title:         deck.deckName ? deck.deckName : file.name.replace(/\.(apkg|colpkg)$/i, ''),
          imageNames:    [...new Set(imageNames)],
          nOfFlashcards: deck.notes.filter((note) => ankiNoteToProblem(note.fields, () => null)).length
        }
      });
    } catch (error) {
      console.log(error);
      this.setState({ status: 'failed', error: "Couldn't read this file - is it a deck exported from Anki?" });
    }
  }

  setProgress = (label, current, total) =>
    this.setState({ progress: { label, current, total } })

  importDeck = async () => {
    const deck = this.state.deck;
    this.setState({ status: 'importing', error: null });
    try {
      const urlByMediaName = {};
      let nOfImagesDone = 0;
      this.setProgress('Uploading images', 0, deck.imageNames.length);
      await runInParallel(deck.imageNames, 4, async (mediaName) => {
        const blob = await deck.readMedia(mediaName);
        if (blob) urlByMediaName[mediaName] = await uploadImage(blob, mediaName).catch(() => null);
        nOfImagesDone += 1;
        this.setProgress('Uploading images', nOfImagesDone, deck.imageNames.length);
      });

      const imageUrlOf = (src) => {
        if (src && /^https?:\/\//i.test(src)) return src;
        const mediaName = mediaNameOf(deck, src);
        return mediaName && urlByMediaName[mediaName] ? urlByMediaName[mediaName] : null;
      };
      const problems = deck.notes.map((note) => ankiNoteToProblem(note.fields, imageUrlOf)).filter(Boolean);

      const courseId = this.props.courseId ?
        this.props.courseId :
        (await api.post.CourseApi.createCourse(false, {
          course: { title: deck.title, description: '', courseCategoryId: 1, ifPublic: false }
        })).id;

      const createdProblemIds = [];
      for (let start = 0; start < problems.length; start += nOfFlashcardsPerRequest) {
        this.setProgress('Adding flashcards', start, problems.length);
        const response = await api.post.ProblemApi.createMany(false, {
          courseId,
          problems: problems.slice(start, start + nOfFlashcardsPerRequest)
        });
        createdProblemIds.push(...response.createdProblemIds);
      }
      this.setProgress('Adding flashcards', problems.length, problems.length);
      analytics.event('imported anki deck', { courseId, nOfFlashcards: createdProblemIds.length, ifNewCourse: !this.props.courseId });

      await this.props.onImported({ courseId, createdProblemIds });
    } catch (error) {
      console.log(error);
      this.setState({
        status: 'failed',
        error: error instanceof TypeError ? "Can't reach Memcode - you seem to be offline." : `The import stopped - ${error.message ? error.message : error}`
      });
    }
  }

  renderDropArea = () =>
    <>
      <FileDropArea
        accept=".apkg,.colpkg"
        onFile={this.readFile}
        className="drop-area"
        label="Drop your Anki deck (.apkg), or"
        chooseLabel="click to upload"
        notAcceptedMessage="That's not an Anki deck (.apkg)"
        textPastedMessage="That's not an Anki deck (.apkg)"
      />
      <p className="hint">
        In Anki: File → Export… → "Anki Deck Package (.apkg)".
      </p>
    </>

  renderDeck = () => {
    const { deck } = this.state;
    return <div className="deck">
      <div className="deck-title">{deck.title}</div>
      <div className="deck-stats">
        {deck.nOfFlashcards} {pluralize(deck.nOfFlashcards, 'flashcard', 'flashcards')}
        {deck.imageNames.length > 0 && `, ${deck.imageNames.length} ${pluralize(deck.imageNames.length, 'image', 'images')}`}
      </div>
      <div className="buttons">
        <button type="button" className="button -purple" disabled={deck.nOfFlashcards === 0} onClick={this.importDeck}>
          {this.props.courseId ? `Import ${deck.nOfFlashcards} ${pluralize(deck.nOfFlashcards, 'flashcard', 'flashcards')}` : 'Create the course'}
        </button>
        <button type="button" className="button -white" onClick={() => this.setState({ status: 'idle', deck: null })}>Choose another file</button>
      </div>
    </div>;
  }

  renderProgress = () => {
    const { label, current, total } = this.state.progress;
    return <div className="progress">
      <div className="progress-label">{label}... {current} / {total}</div>
      <ProgressBar currentAmount={current} maxAmount={Math.max(total, 1)}/>
    </div>;
  }

  render = () =>
    <section className={css.ankiImport}>
      {(this.state.status === 'idle' || this.state.status === 'failed') && this.renderDropArea()}
      {this.state.status === 'reading' && <div className="reading">Reading the deck...</div>}
      {this.state.status === 'ready' && this.renderDeck()}
      {this.state.status === 'importing' && this.state.progress && this.renderProgress()}
      {this.state.error && <div className="error">{this.state.error}</div>}
    </section>
}

export default AnkiImport;
