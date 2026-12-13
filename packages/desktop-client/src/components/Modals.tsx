import { useEffect, useEffectEvent } from 'react';
import type { ComponentType } from 'react';
import { useLocation } from 'react-router';

import { useModalState } from '#hooks/useModalState';
import { modalComponents } from '#modals/modalRegistry';
import { closeModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

export function Modals() {
  const location = useLocation();
  const dispatch = useDispatch();
  const { modalStack } = useModalState();

  const onCloseModal = useEffectEvent(() => {
    if (modalStack.length > 0) {
      dispatch(closeModal());
    }
  });

  useEffect(() => {
    onCloseModal();
  }, [location]);

  return modalStack.map((modal, idx) => {
    // TypeScript can't tie each name to its own options here; the Modal type
    // guarantees they match where the modal is pushed.
    const Component = modalComponents[modal.name] as ComponentType<
      Record<string, unknown>
    >;
    if (!Component) {
      throw new Error(`Unknown modal: ${modal.name}`);
    }
    return <Component key={`${modal.name}-${idx}`} {...modal.options} />;
  });
}
