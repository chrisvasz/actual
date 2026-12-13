import { GenericInput } from '#components/util/GenericInput';

import type { SetActionDraft } from './ruleDrafts';

type SetValueInputProps = {
  action: SetActionDraft;
  onChange: (action: SetActionDraft) => void;
};

/** The input for the value a set action writes, which depends on its field */
export function SetValueInput({ action, onChange }: SetValueInputProps) {
  const { inputKey } = action;
  const inputStyle = { height: 30 };

  switch (action.type) {
    case 'id':
      return (
        <GenericInput
          key={inputKey}
          type="id"
          field={action.field}
          value={action.value}
          onChange={value => onChange({ ...action, value })}
          inputStyle={inputStyle}
        />
      );
    case 'string':
      return (
        <GenericInput
          key={inputKey}
          type="string"
          value={action.value}
          onChange={value => onChange({ ...action, value })}
          inputStyle={inputStyle}
        />
      );
    case 'number':
      return (
        <GenericInput
          key={inputKey}
          type="number"
          numberFormatType="currency"
          value={action.value}
          onChange={value => onChange({ ...action, value })}
          inputStyle={inputStyle}
        />
      );
    case 'date':
      return (
        <GenericInput
          key={inputKey}
          type="date"
          field="date"
          value={action.value}
          onChange={value => onChange({ ...action, value })}
          inputStyle={inputStyle}
        />
      );
    case 'boolean':
      return (
        <GenericInput
          key={inputKey}
          type="boolean"
          value={action.value}
          onChange={value => onChange({ ...action, value })}
          inputStyle={inputStyle}
        />
      );
    default: {
      const unknownAction: never = action;
      throw new Error(`Unknown action type: ${JSON.stringify(unknownAction)}`);
    }
  }
}
