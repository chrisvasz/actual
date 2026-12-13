import { popModal } from '#modals/modalsSlice';
import type { Modal } from '#modals/modalsSlice';
import { useDispatch, useSelector } from '#redux';

type ModalState = {
  onClose: () => void;
  modalStack: Modal[];
  activeModal?: string;
  isActive: (name: string) => boolean;
  isHidden: boolean;
};

export function useModalState(): ModalState {
  const modalStack = useSelector(state => state.modals.modalStack);
  const isHidden = useSelector(state => state.modals.isHidden);
  const dispatch = useDispatch();

  const lastModal = modalStack[modalStack.length - 1];

  return {
    onClose: () => dispatch(popModal()),
    modalStack,
    activeModal: lastModal?.name,
    isActive: name => !lastModal || name === lastModal.name,
    isHidden,
  };
}
