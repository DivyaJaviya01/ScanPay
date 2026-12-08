import React, { useEffect, useState } from 'react';
import { View, Text, Button, Alert, TextInput, ScrollView, TouchableOpacity, Linking, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { generateOTP, addOTPTodatabase, getOrderByOTP, approveOrder } from '../utils/otpDatabase';
import { confirmAction } from '../utils/confirmAction';
import { DEFAULT_UPI_ID, isValidUpiId, loadUpiId, saveUpiId } from '../utils/upiSettings';
import QRCode from 'react-native-qrcode-svg';

function UpiIdEditor({ visible, value, onClose, onSave }) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (visible) {
      setDraft(value);
    }
  }, [visible, value]);

  const handleSave = () => {
    const next = draft.trim();
    if (!isValidUpiId(next)) {
      Alert.alert(
        "Invalid UPI ID",
        "Enter a valid UPI ID, for example:\nshop@okhdfcbank\n9876543210@ybl"
      );
      return;
    }
    onSave(next);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
            <Ionicons name="wallet" size={22} color="#6366f1" />
            <Text style={{ fontSize: 18, fontWeight: '700', marginLeft: 8, color: '#1f2937' }}>
              Receiving UPI ID
            </Text>
          </View>
          <Text style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>
            Payments from the QR code and payment apps go to this UPI ID.
          </Text>

          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="name@bank"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            style={{
              borderWidth: 1,
              borderColor: '#d1d5db',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              fontSize: 16,
              color: '#1f2937',
              marginBottom: 6,
            }}
          />
          <Text style={{ fontSize: 12, color: '#9ca3af', marginBottom: 16 }}>
            Saved on this device. Default: {DEFAULT_UPI_ID}
          </Text>

          <View style={{ flexDirection: 'row' }}>
            <TouchableOpacity
              onPress={onClose}
              style={{
                flex: 1,
                backgroundColor: '#f3f4f6',
                paddingVertical: 12,
                borderRadius: 10,
                alignItems: 'center',
                marginRight: 8,
              }}
            >
              <Text style={{ color: '#4b5563', fontWeight: '600' }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              style={{
                flex: 1,
                backgroundColor: '#6366f1',
                paddingVertical: 12,
                borderRadius: 10,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function Payment({ cart, setCart, onPaymentComplete, onCancel }) {
  const navigation = useNavigation();
  const [selectedMethod, setSelectedMethod] = useState('');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [showOtpDisplay, setShowOtpDisplay] = useState(false);
  const [showPaymentQR, setShowPaymentQR] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [upiId, setUpiId] = useState(DEFAULT_UPI_ID);
  const [showUpiEditor, setShowUpiEditor] = useState(false);

  const totalAmount = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  // Load the UPI ID saved on this device (falls back to the default)
  useEffect(() => {
    let active = true;
    loadUpiId().then((saved) => {
      if (active) setUpiId(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveUpiId = async (next) => {
    setUpiId(next);
    setShowUpiEditor(false);
    try {
      await saveUpiId(next);
    } catch (error) {
      Alert.alert("Could Not Save", error.message);
    }
  };

  // Generate UPI QR code data for Google Pay
  const generateUPIQRData = () => {
    const merchantName = 'ScanPay';
    const transactionNote = `Payment for order ${generatedOtp}`;
    
    // UPI URL format for QR codes
    const upiUrl = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(merchantName)}&am=${totalAmount}&cu=INR&tn=${encodeURIComponent(transactionNote)}`;
    
    return upiUrl;
  };

  const generateAndSendOTP = () => {
    const newOtp = generateOTP();
    setGeneratedOtp(newOtp);
    setShowOtpDisplay(true);
    
    // Add OTP to database for cashier to access
    addOTPTodatabase(newOtp, cart);
    
    Alert.alert(
      "OTP Generated",
      `Your OTP is: ${newOtp}\n\nPlease share this OTP with the cashier.\nThe cashier will review your order and approve payment.`,
      [{ text: "OK" }]
    );
  };

  const checkApprovalStatus = () => {
    if (!generatedOtp) {
      Alert.alert("Error", "No OTP found. Please generate an OTP first.");
      return;
    }

    // Check the actual order status from the database
    const order = getOrderByOTP(generatedOtp);
    
    if (!order) {
      // Order was rejected (deleted from database)
      Alert.alert(
        "Order Rejected",
        "The cashier has rejected your order. Please contact the cashier for more information or try again with a new order.",
        [
          { 
            text: "OK", 
            onPress: () => {
              // Reset the payment process
              handleCancel();
            }
          }
        ]
      );
      return;
    }

    if (order.approved) {
      // Order was approved
      setIsApproved(true);
      Alert.alert(
        "Order Approved!",
        "The cashier has approved your order. You can now proceed with payment.",
        [{ text: "OK" }]
      );
    } else {
      // Order is still pending
      Alert.alert(
        "Order Pending",
        "Your order is still pending approval from the cashier. Please wait a bit longer and check again.",
        [{ text: "OK" }]
      );
    }
  };

  const completePayment = () => {
    if (!generatedOtp) {
      Alert.alert("Error", "No OTP found. Please generate an OTP first.");
      return;
    }

    // Check if order still exists (not rejected)
    const order = getOrderByOTP(generatedOtp);
    if (!order) {
      Alert.alert(
        "Order Rejected",
        "The cashier has rejected your order. You cannot proceed with payment.",
        [
          { 
            text: "OK", 
            onPress: () => {
              handleCancel();
            }
          }
        ]
      );
      return;
    }

    if (!order.approved) {
      Alert.alert("Not Approved", "Please wait for cashier approval before proceeding with payment.");
      return;
    }

    setIsProcessing(true);
    
    // For online payment, open payment app with UPI
    if (selectedMethod === 'online') {
      openPaymentApp();
    } else {
      // For cash payment, just complete
      setTimeout(() => {
        setIsProcessing(false);
        onPaymentComplete();
        setCart([]);
        Alert.alert(
          "Payment Successful!",
          `Cash payment of ₹${totalAmount} completed successfully.\n\nThank you for shopping with us!`,
          [{ text: "OK" }]
        );
      }, 2000);
    }
  };

  const openPaymentApp = () => {
    // Create UPI payment URL for payment apps
    const merchantName = 'ScanPay';
    const transactionNote = 'Payment for order';
    const paymentUrl = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(merchantName)}&am=${totalAmount}&tn=${encodeURIComponent(transactionNote)}`;
    
    // Try to open payment app using deep linking
    Linking.openURL(paymentUrl)
      .then(() => {
        Alert.alert(
          "Payment App Opened",
          "Please complete the payment in your payment app and return here to confirm.",
          [
            { text: "Cancel", style: "cancel" },
            { 
              text: "I've Paid", 
              onPress: () => {
                setIsProcessing(false);
                onPaymentComplete();
                setCart([]);
                Alert.alert(
                  "Payment Successful!",
                  `Online payment of ₹${totalAmount} completed successfully.\n\nThank you for shopping with us!`,
                  [{ text: "OK" }]
                );
              }
            }
          ]
        );
      })
      .catch((error) => {
        console.error('Error opening payment app:', error);
        Alert.alert(
          "Payment Error",
          "Unable to open payment app. Please ensure you have a payment app installed.",
          [
            { text: "OK", onPress: () => setIsProcessing(false) }
          ]
        );
      });
  };

  const handlePaymentMethod = (method) => {
    setSelectedMethod(method);
    generateAndSendOTP();
  };

  const goBackToCart = () => {
    if (onCancel) {
      onCancel();
    }
    navigation.navigate('Bill');
  };

  const handleCancel = () => {
    confirmAction({
      title: 'Cancel Payment',
      message: 'Are you sure you want to cancel the payment process?',
      confirmLabel: 'Yes, Cancel',
      cancelLabel: 'No',
      onConfirm: goBackToCart,
    });
  };

  const handleBackToCart = () => {
    confirmAction({
      title: 'Back to Cart',
      message: 'Return to cart to modify items?',
      confirmLabel: 'Yes, Go Back',
      cancelLabel: 'No',
      onConfirm: goBackToCart,
    });
  };

  if (showPaymentQR) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: '#f8fafc' }}>
        <View style={{ padding: 20 }}>
          {/* Header with Cancel Button */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <TouchableOpacity 
              onPress={handleCancel}
              style={{ 
                backgroundColor: '#ef4444', 
                paddingHorizontal: 16, 
                paddingVertical: 8, 
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center'
              }}
            >
              <Ionicons name="close" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: 'bold', marginLeft: 4 }}>Cancel</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              onPress={handleBackToCart}
              style={{ 
                backgroundColor: '#6b7280', 
                paddingHorizontal: 16, 
                paddingVertical: 8, 
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center'
              }}
            >
              <Ionicons name="arrow-back" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: 'bold', marginLeft: 4 }}>Back to Cart</Text>
            </TouchableOpacity>
          </View>

          <View style={{ backgroundColor: '#6366f1', padding: 20, borderRadius: 12, marginBottom: 20 }}>
            <Text style={{ color: '#fff', fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 }}>
              Online Payment
            </Text>
            <Text style={{ color: '#e0e7ff', fontSize: 16, textAlign: 'center' }}>
              Scan QR code to pay
            </Text>
          </View>

          <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
            <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 20, color: '#1f2937' }}>
              ScanPay Payment QR Code
            </Text>
            
            <View style={{ 
              backgroundColor: '#fff', 
              padding: 15, 
              borderRadius: 12,
              borderWidth: 2,
              borderColor: '#6366f1',
              marginBottom: 20,
              shadowColor: '#6366f1',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.1,
              shadowRadius: 8,
              elevation: 5,
            }}>
              <QRCode
                value={generateUPIQRData()}
                size={200}
                color="#000000"
                backgroundColor="#ffffff"
              />
            </View>
            
            <View style={{ alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#6366f1', marginBottom: 5 }}>
                ₹{totalAmount}
              </Text>
              <Text style={{ fontSize: 14, color: '#6b7280', textAlign: 'center' }}>
                Pay to ScanPay
              </Text>
              <TouchableOpacity
                onPress={() => setShowUpiEditor(true)}
                style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
              >
                <Text style={{ fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>
                  UPI ID: {upiId}
                </Text>
                <Ionicons name="create-outline" size={14} color="#6366f1" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            </View>
            
            <View style={{ 
              backgroundColor: '#f0f9ff', 
              padding: 12, 
              borderRadius: 8, 
              borderLeftWidth: 4, 
              borderLeftColor: '#0ea5e9',
              marginBottom: 20,
              width: '100%'
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Ionicons name="information-circle" size={16} color="#0ea5e9" />
                <Text style={{ fontSize: 14, fontWeight: '600', marginLeft: 4, color: '#0ea5e9' }}>
                  How to pay:
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: '#0c4a6e', lineHeight: 16 }}>
                1. Open Google Pay, PhonePe, or any UPI app{'\n'}
                2. Scan this QR code{'\n'}
                3. Verify amount: ₹{totalAmount}{'\n'}
                4. Enter UPI PIN to complete payment
              </Text>
            </View>
            
            <TouchableOpacity 
              title="Pay"
              onPress={completePayment}
              style={{
                backgroundColor: isApproved ? '#10b981' : '#d1d5db',
                paddingVertical: 14,
                paddingHorizontal: 32,
                borderRadius: 12,
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'center',
                width: '100%'
              }}
              disabled={isProcessing || !isApproved}
            >
              <Ionicons 
                name="card" 
                size={20} 
                color={isApproved ? '#ffffff' : '#9ca3af'} 
                style={{ marginRight: 8 }}
              />
              <Text style={{
                color: isApproved ? '#ffffff' : '#6b7280',
                fontSize: 16,
                fontWeight: 'bold'
              }}>
                Pay
              </Text>
            </TouchableOpacity>
            
            {!isApproved && (
              <View style={{ alignItems: 'center', marginTop: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="time" size={16} color="#ef4444" />
                  <Text style={{ color: '#ef4444', marginLeft: 4, fontSize: 14 }}>
                    Waiting for cashier approval...
                  </Text>
                </View>
              </View>
            )}
          </View>

          <View style={{ backgroundColor: '#fef3c7', padding: 16, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: '#f59e0b' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Ionicons name="information-circle" size={20} color="#d97706" />
              <Text style={{ fontSize: 16, fontWeight: '600', marginLeft: 8, color: '#d97706' }}>
                Payment Instructions
              </Text>
            </View>
            <Text style={{ fontSize: 14, color: '#d97706', lineHeight: 20 }}>
              1. Open your payment app (GPay, PhonePe, etc.){'\n'}
              2. Scan the QR code above{'\n'}
              3. Enter the amount: ₹{totalAmount}{'\n'}
              4. Complete the payment{'\n'}
              5. Click "I've Paid" when done
            </Text>
          </View>

          <UpiIdEditor
            visible={showUpiEditor}
            value={upiId}
            onClose={() => setShowUpiEditor(false)}
            onSave={handleSaveUpiId}
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <View style={{ padding: 20 }}>
        {/* Header with Cancel Button */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <TouchableOpacity 
            onPress={handleCancel}
            style={{ 
              backgroundColor: '#ef4444', 
              paddingHorizontal: 16, 
              paddingVertical: 8, 
              borderRadius: 20,
              flexDirection: 'row',
              alignItems: 'center'
            }}
          >
            <Ionicons name="close" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: 'bold', marginLeft: 4 }}>Cancel</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            onPress={handleBackToCart}
            style={{ 
              backgroundColor: '#6b7280', 
              paddingHorizontal: 16, 
              paddingVertical: 8, 
              borderRadius: 20,
              flexDirection: 'row',
              alignItems: 'center'
            }}
          >
            <Ionicons name="arrow-back" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: 'bold', marginLeft: 4 }}>Back to Cart</Text>
          </TouchableOpacity>
        </View>

        <View style={{ backgroundColor: '#6366f1', padding: 20, borderRadius: 12, marginBottom: 20 }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 }}>
            Checkout
          </Text>
          <Text style={{ color: '#e0e7ff', fontSize: 16, textAlign: 'center' }}>
            Choose your payment method
          </Text>
        </View>

        {/* Order Summary */}
        <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
          <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 16, color: '#1f2937' }}>
            Order Summary
          </Text>
          
          {cart.map(item => (
            <View key={item.id} style={{ 
              flexDirection: 'row', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: '#f3f4f6'
            }}>
              <View>
                <Text style={{ fontSize: 16, fontWeight: '500', color: '#1f2937' }}>
                  {item.name} x{item.qty}
                </Text>
                <Text style={{ fontSize: 14, color: '#6b7280' }}>
                  ₹{item.price} each
                </Text>
              </View>
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#6366f1' }}>
                ₹{item.price * item.qty}
              </Text>
            </View>
          ))}

          <View style={{ 
            flexDirection: 'row', 
            justifyContent: 'space-between', 
            alignItems: 'center',
            paddingTop: 16,
            marginTop: 8,
            borderTopWidth: 2,
            borderTopColor: '#e5e7eb'
          }}>
            <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#1f2937' }}>
              Total Amount:
            </Text>
            <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#6366f1' }}>
              ₹{totalAmount}
            </Text>
          </View>
        </View>

        {/* Payment Methods */}
        <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
          <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 16, color: '#1f2937' }}>
            Select Payment Method
          </Text>
          
          <View style={{ marginBottom: 16 }}>
            <Button 
              title="💳 Online Payment (GPay, PhonePe, etc.)"
              onPress={() => handlePaymentMethod('online')}
              color="#6366f1"
              disabled={selectedMethod !== ''}
            />
          </View>
          
          <Button 
            title="💵 Cash Payment"
            onPress={() => handlePaymentMethod('cash')}
            color="#10b981"
            disabled={selectedMethod !== ''}
          />
        </View>

        {/* Receiving UPI ID */}
        <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
              <Ionicons name="wallet" size={20} color="#6366f1" />
              <View style={{ marginLeft: 8, flexShrink: 1 }}>
                <Text style={{ fontSize: 14, color: '#6b7280' }}>Receiving UPI ID</Text>
                <Text style={{ fontSize: 16, fontWeight: '600', color: '#1f2937' }} numberOfLines={1}>
                  {upiId}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => setShowUpiEditor(true)}
              style={{
                backgroundColor: '#eef2ff',
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center'
              }}
            >
              <Ionicons name="create-outline" size={14} color="#6366f1" />
              <Text style={{ color: '#6366f1', fontWeight: '600', marginLeft: 4, fontSize: 13 }}>Change</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* OTP Display */}
        {showOtpDisplay && (
          <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
              <Ionicons name="key" size={24} color="#6366f1" />
              <Text style={{ fontSize: 18, fontWeight: '600', marginLeft: 8, color: '#1f2937' }}>
                Your OTP
              </Text>
            </View>
            
            <View style={{ 
              backgroundColor: '#f0f9ff', 
              padding: 20, 
              borderRadius: 12, 
              alignItems: 'center',
              borderWidth: 2,
              borderColor: '#0ea5e9',
              marginBottom: 16
            }}>
              <Text style={{ fontSize: 32, fontWeight: 'bold', color: '#0ea5e9', letterSpacing: 8 }}>
                {generatedOtp}
              </Text>
            </View>
            
            <Text style={{ fontSize: 14, color: '#6b7280', textAlign: 'center', marginBottom: 16 }}>
              Share this OTP with the cashier. The cashier will review your order and approve payment.
            </Text>
            
            <Button 
              title="🔄 Check Approval Status"
              onPress={checkApprovalStatus}
              color="#6366f1"
            />
            
            {isApproved && (
              <View style={{ 
                backgroundColor: '#f0fdf4', 
                padding: 12, 
                borderRadius: 8, 
                marginTop: 12,
                alignItems: 'center'
              }}>
                <Text style={{ color: '#16a34a', fontWeight: 'bold' }}>✅ Order Approved!</Text>
                <Text style={{ color: '#16a34a', fontSize: 12 }}>You can now proceed with payment</Text>
              </View>
            )}
          </View>
        )}

        {/* Proceed to Payment */}
        {selectedMethod && (
          <View style={{ backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 }}>
            <TouchableOpacity 
              onPress={() => {
                // Check if order still exists before proceeding
                const order = getOrderByOTP(generatedOtp);
                if (!order) {
                  Alert.alert(
                    "Order Rejected",
                    "The cashier has rejected your order. You cannot proceed with payment.",
                    [
                      { 
                        text: "OK", 
                        onPress: () => {
                          handleCancel();
                        }
                      }
                    ]
                  );
                  return;
                }

                if (!order.approved) {
                  Alert.alert("Not Approved", "Please wait for cashier approval before proceeding with payment.");
                  return;
                }

                if (selectedMethod === 'online') {
                  setShowPaymentQR(true);
                } else {
                  completePayment();
                }
              }}
              style={{
                backgroundColor: isApproved ? '#10b981' : '#d1d5db',
                paddingVertical: 16,
                paddingHorizontal: 24,
                borderRadius: 12,
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'center'
              }}
              disabled={!isApproved}
            >
              <Ionicons 
                name="card" 
                size={20} 
                color={isApproved ? '#ffffff' : '#9ca3af'} 
                style={{ marginRight: 8 }}
              />
              <Text style={{
                color: isApproved ? '#ffffff' : '#6b7280',
                fontSize: 16,
                fontWeight: 'bold'
              }}>
                Proceed to Payment
              </Text>
            </TouchableOpacity>
            
            {!isApproved && (
              <View style={{ alignItems: 'center', marginTop: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="time" size={16} color="#ef4444" />
                  <Text style={{ color: '#ef4444', marginLeft: 4, fontSize: 14 }}>
                    Waiting for cashier approval...
                  </Text>
                </View>
              </View>
            )}
            
            {isApproved && (
              <View style={{ alignItems: 'center', marginTop: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="checkmark-circle" size={16} color="#10b981" />
                  <Text style={{ color: '#10b981', marginLeft: 4, fontSize: 14 }}>
                    Cashier approved! You can proceed with payment.
                  </Text>
                </View>
              </View>
            )}
          </View>
        )}

        {/* Instructions */}
        <View style={{ backgroundColor: '#eff6ff', padding: 16, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: '#3b82f6', marginBottom: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Ionicons name="help-circle" size={20} color="#3b82f6" />
            <Text style={{ fontSize: 16, fontWeight: '600', marginLeft: 8, color: '#1e40af' }}>
              How it works
            </Text>
          </View>
          <Text style={{ fontSize: 14, color: '#1e40af', lineHeight: 20 }}>
            1. Select your payment method{'\n'}
            2. An OTP will be generated for you{'\n'}
            3. Share this OTP with the cashier{'\n'}
            4. Cashier will review and approve your order{'\n'}
            5. Once approved, proceed with payment
          </Text>
        </View>

        <UpiIdEditor
          visible={showUpiEditor}
          value={upiId}
          onClose={() => setShowUpiEditor(false)}
          onSave={handleSaveUpiId}
        />
      </View>
    </ScrollView>
  );
}
