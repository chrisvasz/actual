// @ts-strict-ignore
import React, { useState } from 'react';
import type { ComponentPropsWithoutRef, ComponentType, FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { styles } from '@actual-app/components/styles';
import { View } from '@actual-app/components/view';

import { InputField } from '#components/common/FormFields';
import { Modal, ModalCloseButton } from '#components/common/Modal';
import type { ModalHeader } from '#components/common/Modal';

type SingleInputModalProps = {
  name: string;
  Header: ComponentType<ComponentPropsWithoutRef<typeof ModalHeader>>;
  buttonText: string;
  onSubmit: (value: string) => void;
  onValidate?: (value: string) => string | null;
  initialValue?: string;
  inputLabel?: string;
  inputPlaceholder?: string;
};

export function SingleInputModal({
  name,
  Header,
  buttonText,
  onSubmit,
  onValidate,
  initialValue = '',
  inputLabel,
  inputPlaceholder,
}: SingleInputModalProps) {
  const [value, setValue] = useState(initialValue);
  const [errorMessage, setErrorMessage] = useState(null);

  // Returns whether the value was accepted, so the modal can close
  const _onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const error = onValidate?.(value);
    if (error) {
      setErrorMessage(error);
      return false;
    }

    onSubmit?.(value);
    return true;
  };

  return (
    <Modal name={name}>
      {({ state }) => (
        <>
          <Header
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <Form
            onSubmit={e => {
              if (_onSubmit(e)) {
                state.close();
              }
            }}
          >
            <View>
              <InitialFocus>
                <InputField
                  aria-label={inputLabel}
                  placeholder={inputPlaceholder}
                  defaultValue={value}
                  onChangeValue={setValue}
                />
              </InitialFocus>
              {errorMessage && (
                <FormError
                  style={{
                    paddingTop: 5,
                    marginLeft: styles.largeControlPadding,
                    marginRight: styles.largeControlPadding,
                  }}
                >
                  * {errorMessage}
                </FormError>
              )}
            </View>
            <View
              style={{
                justifyContent: 'center',
                alignItems: 'center',
                paddingTop: 10,
              }}
            >
              <Button
                type="submit"
                variant="primary"
                style={{
                  height: styles.largeControlHeight,
                  marginLeft: styles.largeControlPadding,
                  marginRight: styles.largeControlPadding,
                }}
              >
                {buttonText}
              </Button>
            </View>
          </Form>
        </>
      )}
    </Modal>
  );
}
