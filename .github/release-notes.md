Fixes "speech recognition failed" on PCs with an NVIDIA graphics card.

- Gizmo now downloads NVIDIA's GPU library (cuBLAS, about 400 MB, once) itself when your PC has an NVIDIA card, so speech runs on the GPU without installing CUDA. The download shows in the notch.
- If the GPU can't be used for any reason, speech falls back to the processor instead of failing.
- The setup says when there's no NVIDIA card and suggests All online, which is much faster there.

**Install:** download `Gizmo_1.0.2_x64-setup.exe` below and run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info › Run anyway**.
