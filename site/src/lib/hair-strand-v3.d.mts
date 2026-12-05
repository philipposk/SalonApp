import type { ImageSegmenter } from "@mediapipe/tasks-vision";
export function detectHairForStill(source:HTMLCanvasElement, model:ImageSegmenter, options?:{enabled?:boolean;forceSide?:"left"|"right";maxSide?:number}):{data:Float32Array;w:number;h:number;raised:number;crops:number}|null;
