import {FC, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {
  getSelectedConnectedDevice,
  getSelectedKeyboardAPI,
} from 'src/store/devicesSlice';
import {getSelectedKeycodesVersion} from 'src/store/firmwareSlice';
import {useAppSelector} from 'src/store/hooks';
import {getAST, getMacroBufferSize} from 'src/store/macrosSlice';
import {getMacroAPI} from 'src/utils/macro-api';

// How much of the keyboard's macro memory all saved macros take together
export const MacroUsage: FC = () => {
  const {t} = useTranslation();
  const ast = useAppSelector(getAST);
  const bufferSize = useAppSelector(getMacroBufferSize);
  const protocol = useAppSelector(getSelectedConnectedDevice)?.protocol;
  const api = useAppSelector(getSelectedKeyboardAPI);
  const keycodesVersion = useAppSelector(getSelectedKeycodesVersion);
  const bytesUsed = useMemo(
    () =>
      protocol === undefined || !api
        ? 0
        : getMacroAPI(
            protocol,
            keycodesVersion,
            api,
          ).rawKeycodeSequencesToMacroBytes(ast).length,
    [ast, protocol, keycodesVersion, api],
  );
  if (!bufferSize) {
    return null;
  }
  const percent = (100 * bytesUsed) / bufferSize;
  return (
    <span title={`${bytesUsed} / ${bufferSize} ${t('Bytes')}`}>
      {t('{{percent}}% of macro space used', {
        percent: percent > 0 && percent < 1 ? '<1' : Math.round(percent),
      })}
    </span>
  );
};
