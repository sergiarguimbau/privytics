/** Someone else's server: its emails must not point people to us. */
export const IS_SELF_HOSTED = ['true', '1'].includes(
  process.env.SELF_HOSTED ?? ''
);
