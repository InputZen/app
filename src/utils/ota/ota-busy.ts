// While the firmware updater talks to the keyboard, nothing else may send reports: the updater reads the
// replies itself. The layer polling checks this flag and skips its turn.
let busy = false;

export const setOtaBusy = (value: boolean) => {
  busy = value;
};

export const isOtaBusy = () => busy;
