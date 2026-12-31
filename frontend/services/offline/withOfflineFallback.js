import speCreator from '~/services/speCreator';

// [claude comment] on a connection that is up but delivers nothing (e.g. in a metro), fetch() neither answers nor fails for minutes - after this long the page and the change queue stop waiting for the server
const serverTimeoutMs = 5000;

// [claude comment] fetch() rejects with a TypeError only when the request never reached the server - then, or when the server hasn't answered within waitForServerMs, the page gets the payload rebuilt from the offline download instead; ifOnlyOffline is for things created offline, which the server doesn't know yet
const withOfflineFallback = (dispatch, apiCall, getOfflinePayload, { ifOnlyOffline = false, waitForServerMs = serverTimeoutMs } = {}) => {
  if (ifOnlyOffline) {
    dispatch(speCreator.request());
    return getOfflinePayload()
      .catch(() => undefined)
      .then((offlinePayload) => {
        if (offlinePayload) {
          dispatch(speCreator.success(offlinePayload));
          return offlinePayload;
        } else {
          dispatch(speCreator.failure("This page isn't in the offline download."));
          return Promise.reject(new Error('Not in the offline download'));
        }
      });
  }

  return new Promise((resolve, reject) => {
    let ifSettled = false;
    let speFailure = null;

    const settle = (fn) => {
      if (!ifSettled) {
        ifSettled = true;
        fn();
      }
    };

    const useOfflinePayload = (offlinePayload) => settle(() => {
      dispatch(speCreator.success(offlinePayload));
      resolve(offlinePayload);
    });

    const timer = setTimeout(async () => {
      const offlinePayload = await getOfflinePayload().catch(() => undefined);
      if (offlinePayload) useOfflinePayload(offlinePayload);
    }, waitForServerMs);

    apiCall((spe) => {
      if (ifSettled) return;
      if (spe.status === 'failure') {
        speFailure = spe;
      } else {
        dispatch(spe);
      }
    })
      .then((payload) => {
        clearTimeout(timer);
        settle(() => resolve(payload));
      })
      .catch(async (error) => {
        clearTimeout(timer);
        const offlinePayload = error instanceof TypeError ?
          await getOfflinePayload().catch(() => undefined) :
          undefined;

        if (offlinePayload) {
          useOfflinePayload(offlinePayload);
        } else {
          settle(() => {
            if (speFailure) dispatch(speFailure);
            reject(error);
          });
        }
      });
  });
};

export { serverTimeoutMs };
export default withOfflineFallback;
