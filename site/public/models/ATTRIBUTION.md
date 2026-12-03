# Nail segmentation model

`nails-int8.onnx` finds fingernail outlines for the virtual try-on. It runs in the visitor's browser.

- Model: [mnemic/nails_seg_yolov8](https://huggingface.co/mnemic/nails_seg_yolov8) by mnemic (MNeMoNiCuZ), `nails_seg_s_yolov8_v1.pt`, YOLOv8s-seg, single class `nail`.
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
- Changes: exported to ONNX (640 px, opset 12) and quantized to 8-bit weights by the
  [talentJay-ux/nail-tryon](https://github.com/talentJay-ux/nail-tryon) project. No retraining.
- SHA-256: `27ad00b46b2a57c3011dfda0bd325b88c4358d47a7a6d92d55cfe1e24f15f60b`

## Hair colour try-on

`hair-segmenter-v1.tflite` is the [MediaPipe HairSegmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter#hair_segmentation_model), published by Google and [distributed under Apache-2.0](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Hair). This unmodified v1 model is from Google's MediaPipe model bucket (SHA-256 `2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84`). The preview computes its mask in the browser.

[Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0).

## Experimental live hairstyle preview

`face-landmarker-v1.task` is the [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) by Google. This bundled, unmodified [float16 v1 model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) has SHA-256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`. The [distribution includes upstream Google model cards](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) documenting Apache-2.0; see [license](./APACHE-2.0.txt). It runs locally on the device for face geometry only; no face identification or storage. The wig outlines and strand paths are original to this project.
