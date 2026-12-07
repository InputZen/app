import {useEffect} from 'react';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getViaExtraCaps, pollViaExtraState} from 'src/store/viaExtraSlice';
import {isOtaBusy} from 'src/utils/ota/ota-busy';

const POLL_INTERVAL_MS = 400;

// Polls GET_STATE (which layer the keyboard is on) while the keyboard supports
// it and the browser tab is visible. The next poll is scheduled only after the
// previous one finished, so polls never pile up in the HID command queue.
export const useViaExtraStatePolling = () => {
  const dispatch = useAppDispatch();
  const hasState = !!useAppSelector(getViaExtraCaps)?.hasState;

  useEffect(() => {
    if (!hasState) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (cancelled) return;
      // not while the firmware updater uses the keyboard's HID channel
      if (document.visibilityState === 'visible' && !isOtaBusy()) {
        await dispatch(pollViaExtraState());
      }
      if (!cancelled) {
        timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    };
    tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hasState, dispatch]);
};
