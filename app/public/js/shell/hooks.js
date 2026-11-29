// The shell does not import the app layer. The app registers its actions here at start-up.
export const hooks = {
  navigate: () => {},
  logout: () => {},
};

export const setHooks = (h) => Object.assign(hooks, h);
