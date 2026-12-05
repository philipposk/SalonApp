export type HairMatte = {W:number; H:number; x:number; y:number; w:number; h:number; alpha:Uint8Array; strandLuma?:Uint8Array; tone:[number,number,number]};
export function prepareHairStrands(source:Uint8ClampedArray,w:number,h:number,mask:Float32Array,mw:number,mh:number,options?:{guideMax?:number}):HairMatte;
export function paintHairStrands(source:Uint8ClampedArray,matte:HairMatte,hex:string,options?:{output?:Uint8ClampedArray;strength?:number;natural?:number}):Uint8ClampedArray;
