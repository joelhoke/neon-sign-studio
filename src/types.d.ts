declare module 'imagetracerjs' {
  const tracer: { imagedataToSVG(data: ImageData, options: Record<string, unknown>): string };
  export default tracer;
}
