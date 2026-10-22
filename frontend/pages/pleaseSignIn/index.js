import React from 'react';
import Main from '~/appComponents/Main';
import SignInButtons from '~/appComponents/SignInButtons';

import css from './index.scss';

class Page_pleaseSignIn extends React.Component {
  render = () =>
    <Main className={css.main}>
      <div className="container">
        <div className="space"/>
        <div className="standard-title-and-description">
          <h2 className="title">Sign In</h2>
          <article className="description">
            Sign in with your GitHub or Google account to save and read books and articles, create your own courses, and learn and review flashcards.
          </article>
        </div>

        <SignInButtons/>
      </div>
    </Main>
}

export default Page_pleaseSignIn;
