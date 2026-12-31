import api from '~/api';

import TogglerAndModal from '~/components/TogglerAndModal';
import Loading from '~/components/Loading';

import css from './index.scss';

const DEFAULT_REPEAT_EVERY_HOURS = 24;

// [claude comment] how *this* user learns *this* course - unlike <SettingsModal/>, nothing here is global
class MyLearningModal extends React.Component {
  static propTypes = {
    toggler: PropTypes.element.isRequired,
    courseUserIsLearning: PropTypes.object.isRequired,
    apiStopLearning: PropTypes.func.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  state = {
    formState: this.formStateFromProps(),
    validationError: null,
    // [claude comment] which button waits for a second click - 'allDue' | 'stop' | null
    confirming: null,
    speMakeAllDue: {}
  }

  // [claude comment] repeatEveryHours is null in spaced repetition, so the mode gets its own form field
  formStateFromProps() {
    const hours = this.props.courseUserIsLearning.repeatEveryHours || DEFAULT_REPEAT_EVERY_HOURS;
    const ifDays = hours % 24 === 0;
    return {
      repeatMode:  this.props.courseUserIsLearning.repeatEveryHours ? 'fixed' : 'sm2',
      repeatEvery: ifDays ? hours / 24 : hours,
      repeatUnit:  ifDays ? 'days' : 'hours'
    };
  }

  repeatEveryHours = () => {
    const { repeatEvery, repeatUnit } = this.state.formState;
    return Number.parseInt(repeatEvery, 10) * (repeatUnit === 'days' ? 24 : 1);
  }

  savedMode = () =>
    this.props.courseUserIsLearning.repeatEveryHours ? 'fixed' : 'sm2'

  ifProgressWillBeReset = () =>
    this.state.formState.repeatMode !== this.savedMode()

  isDirty = () => {
    const saved = this.formStateFromProps();
    const { repeatMode, repeatEvery, repeatUnit } = this.state.formState;
    if (repeatMode !== saved.repeatMode) return true;

    return repeatMode === 'fixed' && (String(repeatEvery) !== String(saved.repeatEvery) || repeatUnit !== saved.repeatUnit);
  }

  updateFormState = (formState) =>
    this.setState({ formState, validationError: null })

  handleSave = (closeModal) => {
    const formState = this.state.formState;

    if (formState.repeatMode === 'fixed') {
      const amount = String(formState.repeatEvery).trim();
      if (!/^\d+$/.test(amount) || Number.parseInt(amount, 10) < 1) {
        this.setState({ validationError: `Please enter a whole number of ${formState.repeatUnit}, at least 1.` });
        return;
      }
    }

    api.post.CourseUserIsLearningApi.updateRepeatSchedule(
      false,
      {
        id: this.props.courseUserIsLearning.id,
        repeatEveryHours: formState.repeatMode === 'fixed' ? this.repeatEveryHours() : null
      }
    )
      .then((payload) => {
        this.props.MyActions.updateCourseUserIsLearning(payload.courseUserIsLearning);
        // [claude comment] a reset unlearns every flashcard, so the cached problems are stale
        if (payload.ifProgressWasReset) this.props.MyActions.apiGetCourses();
        closeModal();
      });
  }

  discardSchedule = () =>
    this.setState({ formState: this.formStateFromProps(), validationError: null })

  makeAllDue = (closeModal) =>
    api.post.CourseUserIsLearningApi.makeAllProblemsDue(
      (speMakeAllDue) => this.setState({ speMakeAllDue }),
      { id: this.props.courseUserIsLearning.id }
    )
      .then(() => {
        this.props.MyActions.apiGetCourses();
        this.setState({ confirming: null });
        closeModal();
      })

  stopLearning = (closeModal) => {
    this.setState({ confirming: null });
    closeModal();
    this.props.apiStopLearning();
  }

  renderAction = ({ key, name, hint, confirmHint, label, className, ifBusy, onConfirm }) =>
    <div className="setting" key={key}>
      <span className="name_and_hint">
        <span className="name">{name}</span>
        <span className="hint">{this.state.confirming === key ? confirmHint : hint}</span>
      </span>
      {
        this.state.confirming === key ?
          <span className="confirm-buttons">
            <button type="button" className="setting-button" onClick={() => this.setState({ confirming: null })}>Cancel</button>
            <button type="button" className={`setting-button -confirm ${className}`} disabled={ifBusy} onClick={onConfirm}>{label}</button>
          </span> :
          <button type="button" className={`setting-button ${className}`} onClick={() => this.setState({ confirming: key })}>{label}</button>
      }
    </div>

  renderChoice = (name, fieldName, options) =>
    <span className="choice" role="radiogroup" aria-label={name}>
      {options.map(({ value, label }) =>
        <button
          type="button"
          role="radio"
          key={value}
          className={this.state.formState[fieldName] === value ? '-active' : ''}
          aria-checked={this.state.formState[fieldName] === value}
          onClick={() => this.updateFormState({ ...this.state.formState, [fieldName]: value })}
        >{label}</button>
      )}
    </span>

  renderSchedule = (closeModal) =>
    <>
      <section className="group">
        <div className="settings">
          <div className="setting">
            <span className="name_and_hint"><span className="name">Review schedule</span></span>
            {this.renderChoice('Review schedule', 'repeatMode', [
              { value: 'sm2',   label: 'Spaced repetition' },
              { value: 'fixed', label: 'Fixed interval' }
            ])}
          </div>

          {
            this.state.formState.repeatMode === 'fixed' &&
            <div className="setting">
              <span className="name_and_hint"><span className="name">Repeat every</span></span>
              <span className="interval">
                <input
                  className="text-input"
                  type="number"
                  min="1"
                  aria-label="Repeat every"
                  value={this.state.formState.repeatEvery}
                  onChange={(event) =>
                    this.updateFormState({ ...this.state.formState, repeatEvery: event.target.value })
                  }
                />
                {this.renderChoice('Unit', 'repeatUnit', [
                  { value: 'hours', label: 'Hours' },
                  { value: 'days',  label: 'Days' }
                ])}
              </span>
            </div>
          }
        </div>
      </section>

      {
        this.state.validationError &&
        <div className="validation-error">{this.state.validationError}</div>
      }

      {
        this.ifProgressWillBeReset() &&
        <div className="reset-warning">
          Switching schedules unlearns every flashcard of this course - you'll go
          through them from scratch. This can't be undone.
        </div>
      }

      {
        this.isDirty() &&
        <section className="buttons">
          <button type="button" className="button -white" onClick={this.discardSchedule}>Cancel</button>
          <button type="button" className="button -purple" onClick={() => this.handleSave(closeModal)}>Save</button>
        </section>
      }
    </>

  renderActions = (closeModal) =>
    <section className="group">
      <div className="settings">
        {this.renderAction({
          key:         'allDue',
          name:        'Review everything now',
          hint:        'Put every flashcard back into the review pile',
          confirmHint: 'Every flashcard you learned becomes due right now',
          label:       'Make all due',
          className:   '',
          ifBusy:      this.state.speMakeAllDue.status === 'request',
          onConfirm:   () => this.makeAllDue(closeModal)
        })}
        {this.renderAction({
          key:         'stop',
          name:        'Stop learning',
          hint:        'Memcode won\'t ask you to review this course',
          confirmHint: 'Your progress is kept, in case you resume later',
          label:       'Stop learning',
          className:   '-danger',
          ifBusy:      false,
          onConfirm:   () => this.stopLearning(closeModal)
        })}
      </div>
      <Loading enabledStatuses={['failure']} spe={this.state.speMakeAllDue}/>
    </section>

  render = () =>
    <TogglerAndModal toggler={this.props.toggler}>{(closeModal) =>
      <section className={`standard-modal standard-settings-modal ${css.local}`}>
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">My learning</h2>
        </div>

        <div className="standard-modal__main">
          {this.renderSchedule(closeModal)}
          {this.renderActions(closeModal)}
        </div>
      </section>
    }</TogglerAndModal>
}

export default MyLearningModal;
