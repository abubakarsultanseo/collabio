export const minimumPasswordLength = 12;
export const maximumPasswordBytes = 72;
export const passwordHint = `Use at least ${minimumPasswordLength} characters and no more than ${maximumPasswordBytes} UTF-8 bytes.`;

export function validAccountPassword(password: string) {
  return (
    Array.from(password).length >= minimumPasswordLength &&
    new TextEncoder().encode(password).length <= maximumPasswordBytes
  );
}
