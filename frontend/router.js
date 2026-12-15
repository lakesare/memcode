import { Route, Routes, Navigate, BrowserRouter, useLocation } from 'react-router';
import analytics from './services/analytics';
import {
  RequireAuth, RequireAdmin,
  RedirectToOwnCoursesIfAuthenticated, SignInFromUrlToken
} from '~/appComponents/RouteGuards';

import Page_courses from './pages/courses';
import Page_courses_id_print from './pages/courses_id_print';
import Page_courses_id_review from './pages/courses_id_review';
import Page_courses_id_learn from './pages/courses_id_learn';
import Page_courses_id from './pages/courses_id';

import Page_users_id from './pages/users_id';

import Page_pdfs from './pages/pdfs';
import Page_pdfs_id from './pages/pdfs_id';

// import Page_offline_courses from './pages/offline_courses';
// import Page_offline_courses_id_review from './pages/offline_courses_id_review';

// static pages
import Page_pleaseSignIn from './pages/pleaseSignIn';
import Page_articles_comparison from './pages/articles_comparison';
import Page_articles_welcome from './pages/articles_welcome';
import Page_contact from './pages/contact';
import Page_privacy from './pages/privacy';
import Page_home from './pages/home';

import Page_admin_notifications from './pages/admin_notifications';
import Page_admin_users from './pages/admin_users';
import Page_admin_stats from './pages/admin_stats';
import Page_admin_reader from './pages/admin_reader';
import Page_admin_analytics from './pages/admin_analytics';

const PageViewTracker = () => {
  const { pathname } = useLocation();
  React.useEffect(() => { analytics.pageView(pathname); }, [pathname]);
  return null;
};

// [claude comment] an address this version of the app doesn't know may belong to a newer one that the service worker hasn't switched to yet (it serves the cached app first) - the newest version is loaded once for this address before going to /courses
const UnknownAddress = () => {
  const [ifGivingUp, setIfGivingUp] = React.useState(false);
  React.useEffect(() => {
    const key = `reloadedFor:${window.location.pathname}`;
    let ifTrying = false;
    try {
      ifTrying = !!navigator.serviceWorker && !!navigator.serviceWorker.controller && !sessionStorage.getItem(key);
      if (ifTrying) sessionStorage.setItem(key, 'yes');
    } catch { /* [claude comment] without sessionStorage it could reload forever - go to /courses */ }
    if (!ifTrying) {
      setIfGivingUp(true);
      return;
    }
    const reload = () => window.location.reload();
    setTimeout(reload, 4000);
    navigator.serviceWorker.getRegistration()
      .then((registration) => (registration ? registration.update().then(() => registration) : null))
      .then((registration) => {
        const worker = registration && (registration.installing || registration.waiting);
        if (worker) {
          worker.addEventListener('statechange', () => { if (worker.state === 'activated') reload(); });
        } else {
          reload();
        }
      })
      .catch(reload);
  }, []);
  return ifGivingUp ? <Navigate to="/courses" replace/> : null;
};

// [claude comment] test drives were /courses/:id/review/simulated(/failed) - redirected here rather than by the server, so a browser still running an older cached version of the app (which knows only the old address) isn't sent to an address it doesn't know; ?embed=true goes on to /presentation from the test drive page
const RedirectToTestDrive = () => {
  const location = useLocation();
  return <Navigate to={location.pathname.replace('/review/simulated', '/test-drive') + location.search} replace/>;
};

const router =
  <BrowserRouter>
    <PageViewTracker/>
    <Routes>
      <Route path="/courses"            element={<Page_courses/>}/>
      <Route path="/courses/new"        element={<Navigate to="/courses" replace/>}/>
      <Route path="/courses/:id"        element={<Page_courses_id/>}/>
      <Route path="/courses/:id/learn"  element={<RequireAuth><Page_courses_id_learn/></RequireAuth>}/>
      <Route path="/courses/:id/review" element={<RequireAuth><Page_courses_id_review simulated={false} persistent={false}/></RequireAuth>}/>
      <Route path="/courses/:id/print" element={<RequireAuth><Page_courses_id_print kind="all"/></RequireAuth>}/>
      <Route path="/courses/:id/print-due" element={<RequireAuth><Page_courses_id_print kind="due"/></RequireAuth>}/>
      <Route path="/courses/:id/print-learned" element={<RequireAuth><Page_courses_id_print kind="learned"/></RequireAuth>}/>
      <Route path="/courses/:id/test-drive" element={<Page_courses_id_review simulated/>}/>
      <Route path="/courses/:id/test-drive/failed" element={<Page_courses_id_review simulated failed/>}/>
      <Route path="/courses/:id/test-drive/learn" element={<Page_courses_id_learn testDrive/>}/>
      <Route path="/courses/:id/review/simulated/*" element={<RedirectToTestDrive/>}/>
      <Route path="/courses/:id/presentation" element={<Page_courses_id_review simulated presentation/>}/>
      <Route path="/courses/:id/review/persistent" element={<Page_courses_id_review persistent/>}/>
      <Route path="/courses/:id/review/failed" element={<RequireAuth><Page_courses_id_review failed/></RequireAuth>}/>

      <Route path="/books"       element={<RequireAuth><Page_pdfs/></RequireAuth>}/>
      <Route path="/books/:id"   element={<RequireAuth><Page_pdfs_id/></RequireAuth>}/>

      {/* demo route */}
      <Route path="/demo" element={<Navigate to="/courses/32019/test-drive" replace/>}/>

      <Route path="/users/:id" element={<SignInFromUrlToken><Page_users_id/></SignInFromUrlToken>}/>
      {/* [claude comment] the same wrapper on all three, so moving between them keeps the page instead of building it again */}
      <Route path="/users/:id/folders/:folderId" element={<SignInFromUrlToken><Page_users_id/></SignInFromUrlToken>}/>
      <Route path="/folders/:folderId" element={<SignInFromUrlToken><Page_users_id/></SignInFromUrlToken>}/>
      <Route path="/home" element={<Page_home/>}/>

      {/* static pages */}
      <Route path="/please-sign-in" element={<Page_pleaseSignIn/>}/>
      <Route path="/contact"        element={<Page_contact/>}/>
      <Route path="/privacy"        element={<Page_privacy/>}/>

      {/* articles */}
      <Route path="/"                    element={<RedirectToOwnCoursesIfAuthenticated><Page_articles_welcome/></RedirectToOwnCoursesIfAuthenticated>}/>
      <Route path="/articles/comparison" element={<Page_articles_comparison/>}/>
      <Route path="/articles/welcome"    element={<Page_articles_welcome/>}/>

      {/* admin */}
      <Route path="/admin" element={<RequireAdmin><Page_admin_stats/></RequireAdmin>}/>
      <Route path="/admin/notifications" element={<RequireAdmin><Page_admin_notifications/></RequireAdmin>}/>
      <Route path="/admin/users" element={<RequireAdmin><Page_admin_users/></RequireAdmin>}/>
      <Route path="/admin/reader" element={<RequireAdmin><Page_admin_reader/></RequireAdmin>}/>
      <Route path="/admin/analytics" element={<RequireAdmin key="memcode"><Page_admin_analytics site="memcode"/></RequireAdmin>}/>
      <Route path="/admin/meresei-analytics" element={<RequireAdmin key="meresei"><Page_admin_analytics site="meresei"/></RequireAdmin>}/>

      {/* Catch-all route - redirect any unmatched routes to /courses */}
      <Route path="*" element={<UnknownAddress/>}/>
    </Routes>
  </BrowserRouter>;

export default router;
