'use strict';

// Pre sign-up trigger.
// - Auto-confirms the email so users can log in immediately, but
// - Leaves the user OUTSIDE any group, so the gallery API rejects them
//   until an administrator adds them to the `viewers` group.
// The first user matching ADMIN_EMAIL is bootstrapped to `admins`
// by the post-confirmation trigger.
exports.handler = async (event) => {
  event.response.autoConfirmUser = true;
  event.response.autoVerifyEmail = true;
  return event;
};
