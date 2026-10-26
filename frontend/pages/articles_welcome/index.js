
import Main from '~/appComponents/Main';
import SignInButtons from '~/appComponents/SignInButtons';
import FakeFlashcards from './components/FakeFlashcards';
import Courses from './components/Courses';
import CreateCourseButton from '~/components/CreateCourseButton';
import Icon from '~/components/Icon';

import NewProblem from '~/pages/courses_id/components/NewProblem';

import heartImage from './images/heart.png';

import css from './index.scss';

class Page_articles_welcome extends React.Component {
  renderHeading = (text) =>
    <h2 className="section-heading">
      {text}
    </h2>

  renderExplanation = (text) =>
    <div className="section-explanation">
      {text}
    </div>

  renderFeature = (heading, comment, image, className) =>
    <div className={`feature-box ${className}`}>
      <div className="image">
        {image}
        {/* <img src={heartImage} alt="heart"/> */}
      </div>

      <div className="text">
        <h5>{heading}</h5>
        <p>{comment}</p>
      </div>
    </div>

  render = () =>
    <Main className={`${css.main} -articles-page`}>
      <a className="github-ribbon" target="_blank" rel="noopener noreferrer" href="https://github.com/lakesare/memcode">★ Star on GitHub</a>
      <article className="standard-article-formatting">
        <div className="container">
          <section className="article-headings">

            <h1 className="-glow">Welcome to Memcode</h1>
            <h2 className="subtitle">Memorizing is hard. Let's make everything else easy.</h2>

            <h2 className="more">
              Lightweight <mark>spaced repetition</mark>-based learning site.<br/>
              {/* Thought-through to the detail.<br/> */}
              <span style={{ color: 'rgba(39, 209, 158, 0.84)' }}>With formatting. </span>
              <span style={{ color: 'rgb(244, 126, 177)' }}>With images. </span>
              <span style={{ color: 'rgb(255, 255, 137)' }}>With sound.</span>
            </h2>

            <CreateCourseButton>
              <button className="button -orange -move-up-on-hover -with-radius" type="button">Create your first course →</button>
            </CreateCourseButton>
            {/* <hr/> */}
          </section>

          <section className="article-section features">
            <ul className="feature-list">
              {this.renderFeature(
                'Bold text, code, formulas',
                <>LaTeX formulas, code highlighting, images in your flashcards.</>,
                <Icon name="code"/>,
                'formulas'
              )}
              {this.renderFeature(
                'Sound',
                <>Listen to any flashcard with natural text-to-speech. <br/>Powered by OpenAI's high-quality voice synthesis.</>,
                <Icon name="volume_up" className="-yes"/>,
                'sound'
              )}
              {this.renderFeature(
                'Smooth course creation',
                'Course creators are first class citizens on Memcode.',
                <Icon name="dynamic_feed"/>,
                'creations'
              )}
              {this.renderFeature(
                'Comfortable',
                'We\'re really trying. Software like this tends to become part of your brain, and we want you to feel like returning to Memcode.',
                <Icon name="bathtub"/>,
                'comfortable'
              )}
              {this.renderFeature(
                'Open Source',
                <>Check us out on <a target="blank" href="https://github.com/lakesare/memcode">Github</a>!</>,
                <i className="fa fa-code-fork"/>,
                'open-source'
              )}
              {this.renderFeature(
                'SM2 algorithm',
                'Custom, honed SM2 algorithm.',
                <Icon name="linear_scale"/>,
                'algorithm'
              )}
              {this.renderFeature(
                'We love gif',
                'One of the only sites with the gifs allowed!',
                <Icon name="favorite"/>,
                'gifs'
              )}
              {this.renderFeature(
                'Works offline',
                'Review and edit your courses without internet. Changes sync once you\'re back online.',
                <Icon name="download_for_offline"/>,
                'offline'
              )}
            </ul>
          </section>

          <section className="article-section two-types-of-flashcards">
            {this.renderHeading('Two types of flashcards')}

            <FakeFlashcards/>
          </section>

          <section className="article-section creation">
            {this.renderHeading('Comfortable, blazingly fast course creation')}

            {this.renderExplanation(<>Course creators are first class citizens on Memcode.<br/> Try our editor here.</>)}

            <NewProblem courseId={0} uiAddOptimisticProblem={() => {}} uiUpdateOptimisticProblemIntoOld={() => {}}/>

            <CreateCourseButton>
              <button className="button -orange -move-up-on-hover -with-radius" type="button">Create your own course →</button>
            </CreateCourseButton>
          </section>

          <section className="article-section courses">
            {this.renderHeading('Play selected courses')}

            {this.renderExplanation(<>You can play all courses without signing in, - sign in as soon as you'd like us to offer you flashcards for review based on your progress!</>)}

            <Courses/>
          </section>


          {
            // !this.props.currentUser &&
            <section className="article-section sign-in">
              {this.renderHeading('Welcome')}
              <SignInButtons text="Sign In With"/>
              <img src={heartImage} alt="heart"/>
            </section>
          }

        </div>
      </article>
    </Main>
}

export default Page_articles_welcome;
