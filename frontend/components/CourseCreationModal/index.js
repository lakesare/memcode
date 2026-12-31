import React from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import withRouter from '~/services/withRouter';
import MyDuck from '~/ducks/MyDuck';

import TogglerAndModal from '~/components/TogglerAndModal';
import Loading from '~/components/Loading';
import { TextInput } from '~/components/_standardForm';

import CourseModel from '~/models/CourseModel';
import offlineApi from '~/services/offline/offlineApi';

class CourseCreationModal extends React.Component {
  static propTypes = {
    toggler: PropTypes.element.isRequired,
    history: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    // [claude comment] the folder of the user page the course goes into
    folderId: PropTypes.number
  }

  state = {
    speSave: { status: 'success' },
    formState: {
      title: '',
      description: '',
      courseCategoryId: 1, // Other
      ifPublic: false
    },
    formValidation: {}
  }

  apiCreateCourse = (event) => {
    event.preventDefault();
    const formValidation = CourseModel.validateForm(this.state.formState);
    if (formValidation === true) {
      offlineApi.CourseApi.createCourse(
        spe => this.setState({ speSave: spe }),
        { course: this.state.formState, folderId: this.props.folderId }
      )
        .then((course) => {
          this.props.history.push(`/courses/${course.id}`);
          // Very important to refetch the courses, - otherwise the first problem will not be visibly 'to learn'.
          this.props.MyActions.apiGetCourses();
          if (this.props.folderId) this.props.MyActions.apiGetCourseFolders().catch(() => {});
          // Close the modal after successful creation
          if (this.closeModal) {
            this.closeModal();
          }
        });
    } else {
      this.setState({ formValidation });
    }
  }

  inputProps = () => ({
    formState: this.state.formState,
    updateFormState: (formState) => this.setState({ formState }),
    formValidation: this.state.formValidation
  })

  render = () =>
    <TogglerAndModal toggler={this.props.toggler}>{(closeModal) => {
      // Store closeModal reference for use in apiCreateCourse
      this.closeModal = closeModal;

      return (
        <div className="standard-modal standard-modal--sm">
          <div className="standard-modal__header">
            <h2 className="standard-modal__title">Create Course</h2>
            <div className="standard-modal__description">
              Create, study, share your own flashcards!<br/>
              You'll be able to import flashcards or make the course public after creation.
            </div>
          </div>

          <div className="standard-modal__main">

            <form className="standard-form -no-padding" onSubmit={this.apiCreateCourse}>
              <div className="form-insides">
                <TextInput {...this.inputProps()} label="Title" name="title" autoFocus/>
              </div>

              <button
                className="button -purple standard-submit-button -move-up-on-hover"
                type="submit"
                disabled={this.state.speSave.status === 'request'}
              >
                {this.state.speSave.status === 'request' ? 'Creating...' : 'Create'}
              </button>
              <Loading spe={this.state.speSave} enabledStatuses={["failure"]}/>
            </form>
          </div>
        </div>
      )
    }}</TogglerAndModal>
}

export default withRouter(connect(
  () => ({}),
  (dispatch) => ({
    MyActions: dispatch(MyDuck.getActions)
  })
)(CourseCreationModal));
