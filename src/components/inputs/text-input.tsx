import styled from 'styled-components';

const TextInput = styled.input`
  background: none;
  border: none;
  border-bottom: 1px solid var(--border_color_accent);
  filter: brightness(0.7);
  color: var(--color_accent-text);
  font-size: 1.2rem;
  margin-bottom: 1.5rem;
  padding: 0.5rem;
  transition: all 0.2s ease-out;

  &:focus {
    filter: brightness(1);
    color: var(--color_accent-text);
    outline: none;
  }

  &::placeholder {
    color: var(--color_control);
  }
`;

export default TextInput;
