import ImageTracer from 'imagetracerjs';
self.onmessage = (
  event: MessageEvent<{
    id: number;
    data: ImageData;
    threshold: number;
    invert: boolean;
    detail: number;
  }>,
) => {
  try {
    const { id, data, threshold, invert, detail } = event.data;
    for (let i = 0; i < data.data.length; i += 4) {
      const alpha = data.data[i + 3] / 255;
      let v =
        (data.data[i] * 0.2126 + data.data[i + 1] * 0.7152 + data.data[i + 2] * 0.0722) * alpha +
        255 * (1 - alpha);
      v = v < threshold !== invert ? 0 : 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = 255;
    }
    const svg = ImageTracer.imagedataToSVG(data, {
      ltres: detail,
      qtres: detail,
      pathomit: Math.max(4, detail * 4),
      numberofcolors: 2,
      colorsampling: 0,
      pal: [
        { r: 0, g: 0, b: 0, a: 255 },
        { r: 255, g: 255, b: 255, a: 255 },
      ],
      strokewidth: 0,
      roundcoords: 2,
    });
    self.postMessage({ id, svg });
  } catch (error) {
    self.postMessage({ id: event.data.id, error: String(error) });
  }
};
