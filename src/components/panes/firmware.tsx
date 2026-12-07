import {FC} from 'react';
import styled from 'styled-components';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {faMicrochip} from '@fortawesome/free-solid-svg-icons';
import {useTranslation} from 'react-i18next';
import {Grid, IconContainer, MenuCell, Row} from './grid';
import {Pane} from './pane';
import {MenuTooltip} from '../inputs/tooltip';
import {Pane as FirmwareContent} from './configure-panes/firmware';

const MenuContainer = styled.div`
  padding: 15px 10px 20px 10px;
`;

// The firmware updater has its own section, next to Configure, Key Tester and Settings
export const Firmware: FC = () => {
  const {t} = useTranslation();
  return (
    <Pane>
      <Grid style={{overflow: 'hidden'}}>
        <MenuCell style={{pointerEvents: 'all', borderTop: 'none'}}>
          <MenuContainer>
            <Row $selected={true}>
              <IconContainer>
                <FontAwesomeIcon icon={faMicrochip} />
                <MenuTooltip>{t('Firmware')}</MenuTooltip>
              </IconContainer>
            </Row>
          </MenuContainer>
        </MenuCell>
        <FirmwareContent />
      </Grid>
    </Pane>
  );
};
