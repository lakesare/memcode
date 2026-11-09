import api from '~/api';

import TogglerAndModal from '~/components/TogglerAndModal';

import css from './index.scss';

const DEFAULT_REPEAT_EVERY_HOURS = 24;

// [claude comment] how *this* user learns *this* course - unlike <SettingsModal/>, nothing here is global
class LearningSettingsModal extends React.Component {
  static propTypes = {
    toggler: PropTypes.element.isRequired,
    courseUserIsLearning: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  state = {
    formState: this.formStateFromProps(),
    validationError: null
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

  handleCancel = (closeModal) => {
    this.setState({ formState: this.formStateFromProps(), validationError: null });
    closeModal();
  }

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

  renderSettingsTab = (closeModal) =>
    <>
      <section className="group">
        <h3 className="group-title">This course only</h3>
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

      <section className="buttons">
        <button
          type="button"
          className="button -white"
          onClick={() => this.handleCancel(closeModal)}
        >
          Cancel
        </button>
        <button
          type="button"
          className={`button -purple ${this.isDirty() ? '' : '-disabled'}`}
          disabled={!this.isDirty()}
          onClick={() => this.handleSave(closeModal)}
        >
          Save
        </button>
      </section>
    </>

  render = () =>
    <TogglerAndModal toggler={this.props.toggler}>{(closeModal) =>
      <section className={`standard-modal standard-settings-modal ${css.local}`}>
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Learning Settings</h2>
        </div>

        <div className="standard-modal__main">
          {this.renderSettingsTab(closeModal)}
        </div>
      </section>
    }</TogglerAndModal>
}

export default LearningSettingsModal;
