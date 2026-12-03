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
