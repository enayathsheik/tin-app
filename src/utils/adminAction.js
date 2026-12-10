// Stage changes the TIN super admin makes on behalf of a business (Admin →
// TIN Jobs Admin). Plain functions, unit-tested in test/unit/adminAction.test.js.
//
// On the application: actionByAdmin / actionByUid / actionAt = the LATEST admin
// action (the business can't change them, so they stay after its own moves).
// On the timeline entry: actionByAdmin, so every admin move stays visible.
// firestore.rules adminActionOk() checks the three fields are truthful.

// `update` = stageUpdate(...). The writers turn actionAt into server time.
export function withAdminAction(update, adminUid) {
  const history = update.stageHistory || [];
  const last = history[history.length - 1];
  return {
    ...update,
    stageHistory: [...history.slice(0, -1), { ...last, actionByAdmin: true }],
    actionByAdmin: true,
    actionByUid: adminUid,
    actionAt: last.at,
  };
}

// Was the application's CURRENT stage set by the admin?
export function movedByAdmin(app) {
  const h = Array.isArray(app?.stageHistory) ? app.stageHistory : [];
  return h[h.length - 1]?.actionByAdmin === true;
}
