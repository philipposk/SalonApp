# Nail segmentation model

`nails-int8.onnx` finds fingernail outlines for the virtual try-on. It runs in the visitor's browser.

- Model: [mnemic/nails_seg_yolov8](https://huggingface.co/mnemic/nails_seg_yolov8) by mnemic (MNeMoNiCuZ), `nails_seg_s_yolov8_v1.pt`, YOLOv8s-seg, single class `nail`.
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
- Changes: exported to ONNX (640 px, opset 12) and quantized to 8-bit weights by the
  [talentJay-ux/nail-tryon](https://github.com/talentJay-ux/nail-tryon) project. No retraining.
- SHA-256: `27ad00b46b2a57c3011dfda0bd325b88c4358d47a7a6d92d55cfe1e24f15f60b`
