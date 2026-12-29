package javax.wireless.messaging;

public interface MessageConnection extends javax.microedition.io.Connection {
    String TEXT_MESSAGE = "text", BINARY_MESSAGE = "binary";
    Message newMessage(String type);
    Message newMessage(String type, String addr);
    void send(Message m) throws java.io.IOException;
    Message receive() throws java.io.IOException;
}
