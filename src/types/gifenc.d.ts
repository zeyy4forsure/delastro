declare module "gifenc" {
  export type PaletteColor = number[];

  export interface QuantizeOptions {
    format?: "rgb565" | "rgb444" | "rgba4444";
    oneBitAlpha?: boolean;
    clearAlpha?: boolean;
    clearAlphaThreshold?: number;
    clearAlphaColor?: number;
  }

  export interface WriteFrameOptions {
    palette?: PaletteColor[];
    delay?: number;
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
    dispose?: number;
    first?: boolean;
  }

  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: WriteFrameOptions,
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  }

  const gifenc: {
    GIFEncoder(): GifEncoderInstance;
    quantize(
      rgba: Uint8Array | Uint8ClampedArray,
      maxColors: number,
      options?: QuantizeOptions,
    ): PaletteColor[];
    applyPalette(
      rgba: Uint8Array | Uint8ClampedArray,
      palette: PaletteColor[],
      format?: "rgb565" | "rgb444" | "rgba4444",
    ): Uint8Array;
  };

  export default gifenc;
}
