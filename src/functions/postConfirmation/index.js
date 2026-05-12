'use strict';

const {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} = require('@aws-sdk/client-cognito-identity-provider');

const cognito = new CognitoIdentityProviderClient({});
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase();

// Post-confirmation trigger.
// Bootstrap: if the confirmed user's email matches ADMIN_EMAIL, place them
// in the `admins` group. Every other user remains ungrouped (pending
// approval) until an administrator promotes them to `viewers`.
exports.handler = async (event) => {
  const email = (event.request?.userAttributes?.email || '').toLowerCase();
  if (ADMIN_EMAIL && email === ADMIN_EMAIL) {
    await cognito.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: event.userPoolId,
        Username: event.userName,
        GroupName: 'admins',
      })
    );
  }
  return event;
};
