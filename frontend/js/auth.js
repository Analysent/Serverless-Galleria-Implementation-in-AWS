// Cognito authentication helpers using amazon-cognito-identity-js.
(function () {
  const { CognitoUserPool, CognitoUser, AuthenticationDetails, CognitoUserAttribute } =
    AmazonCognitoIdentity;
  const cfg = window.GALLERIA_CONFIG;

  const userPool = new CognitoUserPool({
    UserPoolId: cfg.userPoolId,
    ClientId: cfg.userPoolClientId,
  });

  function currentUser() {
    return userPool.getCurrentUser();
  }

  function getSession() {
    return new Promise((resolve, reject) => {
      const u = currentUser();
      if (!u) return reject(new Error('No session'));
      u.getSession((err, session) => {
        if (err || !session?.isValid()) return reject(err || new Error('Invalid session'));
        resolve({ user: u, session });
      });
    });
  }

  async function getIdToken() {
    const { session } = await getSession();
    return session.getIdToken().getJwtToken();
  }

  function getGroupsFromToken(jwt) {
    try {
      const payload = JSON.parse(atob(jwt.split('.')[1]));
      const g = payload['cognito:groups'];
      if (!g) return [];
      return Array.isArray(g) ? g : [g];
    } catch {
      return [];
    }
  }

  function signIn(email, password) {
    return new Promise((resolve, reject) => {
      const user = new CognitoUser({ Username: email, Pool: userPool });
      const details = new AuthenticationDetails({ Username: email, Password: password });
      user.authenticateUser(details, {
        onSuccess: (session) => resolve({ user, session, mfaRequired: false }),
        onFailure: reject,
        totpRequired: () => resolve({ user, session: null, mfaRequired: true }),
      });
    });
  }

  function completeMfa(user, code) {
    return new Promise((resolve, reject) => {
      user.sendMFACode(
        code,
        { onSuccess: resolve, onFailure: reject },
        'SOFTWARE_TOKEN_MFA'
      );
    });
  }

  function signUp(email, password) {
    return new Promise((resolve, reject) => {
      userPool.signUp(
        email,
        password,
        [new CognitoUserAttribute({ Name: 'email', Value: email })],
        null,
        (err, result) => (err ? reject(err) : resolve(result))
      );
    });
  }

  function signOut() {
    const u = currentUser();
    if (u) u.signOut();
  }

  window.GalleriaAuth = {
    currentUser,
    getSession,
    getIdToken,
    getGroupsFromToken,
    signIn,
    completeMfa,
    signUp,
    signOut,
  };
})();
