import {
  getSelectedDefinition,
  getSelectedKeyDefinitions,
} from 'src/store/definitionsSlice';
import {useAppSelector} from 'src/store/hooks';
import {DisplayMode, NDimension} from 'src/types/keyboard-rendering';
import {useLocation} from 'wouter';
import {getKeyboardCanvas} from './configure';

const EMPTY_ARR = [] as any[];

// The keyboard on the Firmware page: the shape of the connected keyboard drawn the way the
// Design page draws a definition (no keymap, no legends, nothing to select).
export const FirmwareKeyboard = (props: {
  dimensions?: DOMRect;
  nDimension: NDimension;
}) => {
  const [path] = useLocation();
  const keys = useAppSelector(getSelectedKeyDefinitions);
  const definition = useAppSelector(getSelectedDefinition);
  if (path !== '/firmware' || !definition || !props.dimensions) {
    return null;
  }
  const KeyboardCanvas = getKeyboardCanvas(props.nDimension);
  return (
    <KeyboardCanvas
      matrixKeycodes={EMPTY_ARR}
      keys={keys}
      selectable={false}
      definition={definition}
      containerDimensions={props.dimensions}
      mode={DisplayMode.Design}
    />
  );
};
