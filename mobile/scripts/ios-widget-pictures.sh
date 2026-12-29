#!/bin/bash
# Draws the iPhone widgets to pictures on a Mac, without a simulator: mobile/build/widgets/ios.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/widgets/ios
swiftc -swift-version 5 -parse-as-library ios/App/Widgets/WidgetModel.swift ios/App/Widgets/WidgetViews.swift scripts/ios-widget-pictures.swift -o build/widget-pictures
build/widget-pictures scripts/widget-samples.json build/widgets/ios
ls build/widgets/ios
