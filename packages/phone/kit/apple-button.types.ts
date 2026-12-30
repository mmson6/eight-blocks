export interface AppleButtonProps {
  readonly onPress: () => void;
  readonly busy: boolean;
  /** On a photo or by night. Apple has only this one and a black one. */
  readonly white: boolean;
  readonly height: number;
}
